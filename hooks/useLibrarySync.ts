import { useCallback, useEffect, useRef, useState } from 'react';
import type { StoredItem } from '../types';
import { logout } from '../services/auth';
import { deleteItemRecords, loadData, saveData, storeMissingItemHashes, subscribeLibraryWriteFailures } from '../services/libraryStore';
import { dropExpiredTombstones } from '../services/sync';
import { createImageUploadRetry, stripAndStoreImages } from '../services/libraryImages';
import { setReloadGuard } from '../services/appUpdate';
import { EXTERNAL_NAV_EVENT } from '../services/externalNavigation';
import { readPendingReviewMutations } from '../services/reviewQueue';
import { prepareStoredLibrary } from '../services/libraryLaunch';
import { sendBeforeLeaving } from '../services/unsentChanges';
import { subscribeToServerMutations } from '../services/syncSignals';
import type { ForceSyncPhase } from '../services/jobNotices';
import { log, logError, warn } from '../services/logger';
import { useLatest } from './useStableValue';
import type { Library } from './useLibrary';

// Older builds mirrored the library into localStorage. It never fit, and its stripped copies could
// overwrite full items, so drop them and leave the quota to the synchronous review outbox. The open card's
// saved context goes too: restoring it crashed DetailView on stale items, so it's no longer read.
const clearLegacyLibraryCaches = (): void => {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith('vps_items_cache') || key?.startsWith('popdict_items') || key === 'app_last_hidden' || key === 'app_detail_context') {
        localStorage.removeItem(key);
      }
    }
  } catch { /* storage unavailable */ }
};

// How long signing out, or reloading for a new version, waits for this device's unsent changes before it
// goes ahead anyway.
const SIGN_OUT_FLUSH_MS = 10_000;

/**
 * Loading the library from this device and keeping it saved there, and syncing it with the server: the first
 * sync, the background pulls, the debounced pushes, and sending what's unsent before a sign-out or a reload.
 */
export function useLibrarySync(
  userId: string,
  library: Library,
  { flushPendingReviews, closeUndoOffer, prefetchImages }: {
    flushPendingReviews: () => Promise<void>;
    closeUndoOffer: () => void;
    prefetchImages: (items: StoredItem[], mode?: 'priority' | 'all') => Promise<unknown>;
  },
) {
  const {
    savedItems, latestItemsRef, userSaveData, adoptStoredLibrary, hasUnsentChanges, inSyncLane, pushNow, pushDirtyItems,
    noteOnline, retryPushIfDue, syncFullSnapshot, syncWithServer,
  } = library;
  // Becomes true once IndexedDB has been read (or failed), whether or not it held any items.
  const [isLoaded, setIsLoaded] = useState(false);
  // This device's library couldn't be read; the launch waits for a retry or an explicit choice of the
  // server copy, so the server's copy doesn't overwrite unsynced changes still stored here.
  const [libraryReadFailed, setLibraryReadFailed] = useState(false);
  const [libraryLoadAttempt, setLibraryLoadAttempt] = useState(0);

  // Saving the library on this device keeps failing (storage full, say): unsynced changes then live only in
  // this tab until they reach the server.
  const [libraryWriteFailed, setLibraryWriteFailed] = useState(false);
  useEffect(() => subscribeLibraryWriteFailures(setLibraryWriteFailed), []);

  // Force sync — uploads changed items, pulls remote, merges. Its pill says how far it has got, then how it ended: up
  // to date for 2.5 s, or failed, with Retry, for 6 s. A second tap while it runs does nothing.
  const [forceSync, setForceSync] = useState<ForceSyncPhase | null>(null);
  const forceSyncInProgressRef = useRef(false);
  const forceSyncTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(forceSyncTimerRef.current), []);
  const handleForceSync = useCallback(async () => {
    if (forceSyncInProgressRef.current) return;
    forceSyncInProgressRef.current = true;
    window.clearTimeout(forceSyncTimerRef.current);
    setForceSync('syncing');

    let ended: ForceSyncPhase = 'done';
    try {
      await flushPendingReviews();
      await inSyncLane(async () => {
        await syncFullSnapshot();
        const pushed = await pushNow();
        if (pushed > 0) log(`Server: Force sync uploaded ${pushed} changed items`);
      });
    } catch (e) {
      logError("Force Sync Failed:", e);
      ended = 'failed';
    } finally {
      forceSyncInProgressRef.current = false;
    }
    setForceSync(ended);
    forceSyncTimerRef.current = window.setTimeout(() => setForceSync(null), ended === 'done' ? 2_500 : 6_000);
  }, [flushPendingReviews, inSyncLane, syncFullSnapshot, pushNow]);

  // Signing out ends the server session, and reloading for a new version ends the page, so anything this
  // device hasn't sent would wait for the next sign-in or launch. Send it first, without letting a slow
  // server hold either up for long.
  const sendUnsentChanges = useCallback(async (): Promise<void> => {
    await sendBeforeLeaving({
      closeUndoOffer,
      saveLocal: () => (isLoaded && latestItemsRef.current.length > 0 ? userSaveData(latestItemsRef.current) : undefined),
      flushReviews: () => flushPendingReviews(),
      push: () => pushDirtyItems(),
      timeoutMs: SIGN_OUT_FLUSH_MS,
      onError: error => warn('Unsent changes stay on this device until the next launch:', error),
    });
  }, [closeUndoOffer, isLoaded, latestItemsRef, userSaveData, flushPendingReviews, pushDirtyItems]);

  // The stuck-sync pill's Retry: the reviews, then a pull of what changed and a push, cheaper than Sync now's full
  // snapshot. The push goes out even when the pull fails, and it succeeding takes the pill away.
  const retrySync = useCallback(async () => {
    try {
      await flushPendingReviews();
      await inSyncLane(async () => {
        await syncWithServer().catch(error => warn('Pulling changes will retry:', error));
        await pushNow();
      });
    } catch (error) {
      warn('Unsent changes stay on this device until a push gets through:', error);
    }
  }, [flushPendingReviews, inSyncLane, syncWithServer, pushNow]);

  const handleSignOut = useCallback(async (): Promise<boolean> => {
    await sendUnsentChanges();
    return logout();
  }, [sendUnsentChanges]);

  // A new version's reload waits for changes still on their way to the server (services/appUpdate), and
  // sends them first. Items the server refused don't count: they wait for the next edit.
  useEffect(() => setReloadGuard({ hasUnsentChanges, beforeReload: sendUnsentChanges }), [hasUnsentChanges, sendUnsentChanges]);

  // Saves the library on this device at once, for moments when a later save may never come: the page going
  // away or into the background, or a link about to open outside the app. Only items replaced since their last
  // write are written, so this is cheap when nothing changed. False when there's nothing to save.
  const saveNow = useCallback((when: string): boolean => {
    const currentItems = latestItemsRef.current;
    if (!isLoaded || currentItems.length === 0) return false;
    userSaveData(currentItems).catch(e => warn(`Failed to save ${when}:`, e));
    return true;
  }, [latestItemsRef, isLoaded, userSaveData]);

  // Save data before page unload (refresh, close tab, navigate away)
  // This is a critical safety net to prevent data loss
  useEffect(() => {
    // Reviews are already in the synchronous outbox; IndexedDB may not finish but is worth trying.
    const handleBeforeUnload = () => { saveNow('on beforeunload'); };

    // iOS Safari often skips beforeunload; pagehide fires there as the page goes away.
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [saveNow]);

  // Save data when app goes to background. Returning triggers the delta pull below.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' && saveNow('on visibility change')) {
        // Best-effort server push before the OS suspends the page
        pushDirtyItems().catch(e => {
          warn("Server push on background failed:", e);
        });
      }
    };

    // The card views announce a link they're about to open in a new window: on iOS the installed app may
    // reload when the user comes back, and this runs before the app goes to the background.
    const handleBeforeExternalNav = () => {
      if (saveNow('to IDB before external nav')) log("💾 Saving state before external navigation...");
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener(EXTERNAL_NAV_EVENT, handleBeforeExternalNav);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener(EXTERNAL_NAV_EVENT, handleBeforeExternalNav);
    };
  }, [saveNow, pushDirtyItems]);

  // 1. Initialize Local Storage (Load from IndexedDB) + Auto-migrate SRS
  useEffect(() => {
    const initStorage = async () => {
        try {
            clearLegacyLibraryCaches();
            // IndexedDB is the only local copy of the library; the server sync fills anything it lacks.
            // Records that can't be used are left out, old ones migrated, and queued reviews laid back over
            // them (services/libraryLaunch). Each step replaces only the items it changes, so the save below
            // writes just those.
            const stored = await loadData(userId);
            const prepared = prepareStoredLibrary(stored, readPendingReviewMutations(userId), Date.now());
            log(`📦 Loaded ${prepared.items.length} items from IndexedDB`);

            // Strip images from items → IDB (keep ~143MB out of React state). If they can't be stored,
            // they stay inline for now and the next launch tries again.
            let processedItems = await stripAndStoreImages(prepared.items, userId).catch(error => {
                warn('Inline images stay in memory until the next launch:', error);
                return prepared.items;
            });

            // Tombstones past retention have reached every device
            const pruned = dropExpiredTombstones(processedItems);
            processedItems = pruned.items;
            await deleteItemRecords(pruned.droppedIds, userId)
                .catch(error => warn('Expired deletions stay stored until the next launch:', error));

            adoptStoredLibrary(processedItems, prepared.cursor);

            // Write back the items the steps above replaced
            await saveData(processedItems, userId);
            setIsLoaded(true);
        } catch (e) {
            logError("Failed to initialize storage", e);
            setLibraryReadFailed(true);
        }
    };
    initStorage();
  }, [userId, libraryLoadAttempt, adoptStoredLibrary]);

  // 2. SERVER SYNC — once local data is loaded, pull what changed since it was stored
  const initialServerSyncDoneRef = useRef(false);
  // Pictures stored here whose upload failed go up again once a sync gets through (services/libraryImages).
  const [imageUploadRetry] = useState(() => createImageUploadRetry(userId));
  // A launch whose first sync failed (offline, say) leaves the push of changes made before it, and the
  // image download, to the first background pull that gets through.
  const initialSyncIncompleteRef = useRef(false);
  useEffect(() => {
    if (!isLoaded) return;
    const syncFromServer = async () => {
      try {
        await flushPendingReviews();
        await inSyncLane(async () => {
          // Server items carry image markers, never base64, so there is nothing to strip.
          await syncWithServer();
          const pushed = await pushNow();
          if (pushed > 0) log(`Server: uploaded ${pushed} items that differed from the server`);
        });
        void prefetchImages(latestItemsRef.current);
        imageUploadRetry.synced();
      } catch (error) {
        logError("Initial server sync failed:", error);
        initialSyncIncompleteRef.current = true;
      } finally {
        initialServerSyncDoneRef.current = true;
      }
      storeMissingItemHashes(userId)
        .catch(error => warn('Storing item hashes will retry on the next launch:', error));
    };
    void syncFromServer();
  }, [isLoaded, userId, flushPendingReviews, inSyncLane, syncWithServer, pushNow, prefetchImages, latestItemsRef, imageUploadRetry]);

  const deltaPullInProgressRef = useRef(false);
  const pullServerChanges = useCallback(async () => {
    if (!initialServerSyncDoneRef.current || deltaPullInProgressRef.current ||
        !navigator.onLine || document.visibilityState !== 'visible') return;
    deltaPullInProgressRef.current = true;
    try {
      await flushPendingReviews();
      await inSyncLane(async () => {
        // A push that failed goes out again once its retry is due (services/syncRetry), whether or not the pull gets
        // through: the two can fail for different reasons.
        const retryFailedPush = () => retryPushIfDue().catch(error => warn('The unsent changes will go again:', error));
        try {
          await syncWithServer();
        } catch (error) {
          await retryFailedPush();
          throw error;
        }
        if (!initialSyncIncompleteRef.current) {
          await retryFailedPush();
          return;
        }
        await pushNow();
        initialSyncIncompleteRef.current = false;
        void prefetchImages(latestItemsRef.current);
      });
      imageUploadRetry.synced();
    } catch (error) {
      warn('Background sync will retry:', error);
      imageUploadRetry.retryAfterNextSync();
    } finally {
      deltaPullInProgressRef.current = false;
    }
  }, [flushPendingReviews, inSyncLane, syncWithServer, retryPushIfDue, pushNow, prefetchImages, latestItemsRef, imageUploadRetry]);

  useEffect(() => {
    if (!isLoaded) return;
    const tick = () => { void pullServerChanges(); };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick();
    };
    // Back online, a push that was failing is due at once, with its backoff started over.
    const handleOnline = () => {
      noteOnline();
      imageUploadRetry.retryAfterNextSync();
      tick();
    };
    const timer = window.setInterval(tick, 8_000);
    const unsubscribe = subscribeToServerMutations(tick);
    window.addEventListener('online', handleOnline);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', handleVisibility);
    tick();
    return () => {
      window.clearInterval(timer);
      unsubscribe();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isLoaded, pullServerChanges, imageUploadRetry, noteOnline]);

  // 3. SAVE EFFECTS (Persistence + Server Sync)
  // Changes reach this device's storage a moment after they settle, so closing the page, a crash or the OS
  // discarding a background tab loses at most that moment. Only items replaced since their last write are
  // written. Unmounting (the app-wide error screen) writes what's pending instead of dropping it.
  const userSaveDataRef = useLatest(userSaveData);
  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(() => {
      userSaveData(latestItemsRef.current).catch(e => logError("Local save error:", e));
    }, 300);
    return () => clearTimeout(timer);
  }, [savedItems, isLoaded, userSaveData, latestItemsRef]);
  useEffect(() => () => {
    if (latestItemsRef.current.length > 0) {
      userSaveDataRef.current(latestItemsRef.current).catch(e => logError("Local save on unmount failed:", e));
    }
  }, [latestItemsRef, userSaveDataRef]);

  // The server push waits for changes to pause for 5 s, but a steady stream of changes (a study session)
  // holds it back for at most 30 s.
  const pushDeadlineRef = useRef<number | null>(null);
  useEffect(() => {
    if (!isLoaded) return;

    const now = Date.now();
    pushDeadlineRef.current ??= now + 30_000;
    const timer = setTimeout(async () => {
      pushDeadlineRef.current = null;
      try {
        // Writes only the items replaced since their last write.
        await userSaveData(latestItemsRef.current);
        // Pushes the unsent items (services/unsentChanges), which may be none: those held for an undo, refused, or
        // waiting on the review outbox are left out.
        await pushDirtyItems();
      } catch (e) {
        logError("Sync error:", e);
      }
    }, Math.max(0, Math.min(5_000, pushDeadlineRef.current - now)));

    return () => clearTimeout(timer);
  }, [savedItems, isLoaded, userSaveData, latestItemsRef, pushDirtyItems]);

  // What the screen for an unreadable library offers: another try, or the server's copy.
  const retryLibraryLoad = () => { setLibraryReadFailed(false); setLibraryLoadAttempt(attempt => attempt + 1); };
  const openWithServerCopy = () => { setLibraryReadFailed(false); setIsLoaded(true); };

  return {
    isLoaded, libraryReadFailed, retryLibraryLoad, openWithServerCopy, forceSync, libraryWriteFailed, handleForceSync,
    retrySync, handleSignOut,
  };
}
