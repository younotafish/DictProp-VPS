import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { getItemImageUrl, type SearchResult, type SentenceData, type StoredItem, type VocabCard } from '../../types';
import { OfflineImage } from '../../components/OfflineImage';
import { SentenceAnalysisView } from '../../components/SentenceAnalysisView';
import { SessionPreload } from '../../components/SessionPreload';
import { getMasteryColors } from '../../components/mastery';
import { useEscapeLayer } from '../../components/escapeStack';
import { CARD_VIEW_LAYER, isDialogAboveCardView } from './dialogAbove';
import { useOverlay } from '../../components/overlayStack';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import { analysisPlaceholderState } from '../../services/sentenceAnalysisState';
import { connectedSpeechIpa } from '../../services/sentencePronunciation';
import { useKeyboardNavigation, useWheelNavigation } from '../../hooks/useKeyboardNavigation';
import { useWarmImages } from '../../hooks/useWarmImages';
import { useLatest } from '../../hooks/useStableValue';
import { ensureTimings, prefetchAudioFiles, prefetchTTS, preloadAudio, speakNatural, stopCurrent, type PlaybackState } from '../../services/neuralTts';
import { styleChangeReplay } from '../../services/audio/playbackToggle';
import { getTtsStyle, setTtsStyle, type TtsStyle, type VoiceSource } from '../../services/ttsSettings';
import { stripSentenceMarkers } from '../../services/sentenceMarkers';
import { normalizeSentenceIdentity } from '../../services/sentenceIdentity';
import { endLesson, noteLessonSentence } from '../../services/lessonTrail';
import { catalogFavoriteKey } from '../../services/catalogFavorites';
import { preloadCards } from './cardReading';
import { useAutoplayPreloadPlan } from './useAutoplayPreloadPlan';
import { resolveSentenceUnderReview } from './sentenceUnderReview';
import { withSpeechStyle } from './speechStyle';
import {
  flushLearnLater, learnLaterKnown, learnLaterState, learnLaterVersion, setLearnLater, subscribeLearnLater, syncLearnLater,
} from '../../services/learnLater';
import { automaticWrite, liveIdsAmong, ownSentenceIds, useLeaveGoneItems } from './goneItems';
import { lessonReviewPill, memorizedCount, sentenceRowState } from './sentenceRowState';
import { PLATFORM } from '../../services/platform';
import { RememberToast } from './RememberToast';
import { SentenceHero } from './SentenceHero';
import { useGrammarNotesPreload } from './PhraseBody';
import { SentenceHeaderRow } from './SentenceHeaderRow';
import { SentenceActionsRow } from './SentenceActionsRow';
import { SentencePlaybackControls } from './SentencePlaybackControls';
import { SentenceImagePanel } from './SentenceImageAttach';
import { useCardNavigation } from './useCardNavigation';
import { useCommandKeyHeld } from './useCommandKeyHeld';
import { useAutoPlay } from './useAutoPlay';
import { useAutoPlayReader, type AutoPlayReaderControls } from './useAutoPlayReader';
import { useSpeechStyle, useVoiceSource } from './useSpeechStyle';
import { useRememberToast } from './useRememberToast';
import { holdsSavedSentence, useSavedSentenceIndex } from './useSavedSentenceIndex';
import { useSentenceEnrichment } from './useSentenceEnrichment';
import { useSentenceImageAttach } from './useSentenceImageAttach';
import { useSentenceCopy } from './useSentenceCopy';
import { useSentencePlayback } from './useSentencePlayback';
import { useExampleSpeech } from './useExampleSpeech';
import { usePassKeysToFocusedControl } from './usePassKeysToFocusedControl';
import { useSentenceActions } from './useSentenceActions';
import { useSentenceGestures } from './useSentenceGestures';
import { useSelectionLookup } from './useSelectionLookup';
import { useSentenceShortcuts } from './useSentenceShortcuts';
import { useStudySignals } from './useStudySignals';
import { isOwnSentence } from '../../services/learningLoop/standing';
import { acceptDestructive } from '../../services/actionGuards';
import type { SentenceReviewViewProps } from './types';

/**
 * Sentence review, opened from the Sentences tab, a catalog, or a word card's example: each group is one saved
 * sentence's source card, and sentenceItems[i] is the sentence reviewed at groups[i]. The sentence fills the page
 * with its banner; its analysis is a second page to the right. The source card itself only feeds P, Cmd/Ctrl+1–4
 * and the lock screen's picture.
 */
export function SentenceReviewView({
  groups,
  initialGroupIndex = 0,
  initialItemIndex = 0,
  navigationKey,
  onClose,
  onSave,
  onPatchItem,
  onRemoveFromView,
  onDelete,
  onResetSRS,
  savedSentenceItems = [],
  onSearch,
  onLazyLoadImage,
  onUpdateSRS,
  onSaveSentence,
  sentenceItems,
  followIds,
  findSaved,
  onOpenCard,
  interactionLocked = false,
  sentencePreviewOnly = false,
  onAttachImage,
  reviewSessionId,
  sentenceExitLabel: exitLabelOverride,
  studyUserId,
  studySource,
  learnLaterUserId,
  catalogFavoriteIds,
  onToggleCatalogFavorite,
  onCommitItemChanges,
}: SentenceReviewViewProps) {
  // The page behind goes inert while a card is open; closing it gives focus back to what opened it.
  useOverlay();
  // A phrase card opened after the lesson shows its grammar notes at once: their code loads while the lesson is idle.
  useGrammarNotesPreload();

  const { isMobile, isMacDesktop } = PLATFORM;

  // The sentence page's scroller: a long sentence with a picture scrolls in it, and each new sentence starts at its top.
  const heroScrollRef = useRef<HTMLDivElement>(null);
  // The study signals' notes (useStudySignals, set up below once the sentence on screen is known), for the handlers
  // declared before it.
  const studySignalsRef = useRef<ReturnType<typeof useStudySignals> | null>(null);

  // State for navigation between sentences (a group each). Sentences of one word share its source card, so the view
  // follows the sentence on screen by its id, or by the caller's followIds, when the run changes.
  const sentenceIds = useMemo(() => followIds ?? sentenceItems.map(item => item.data.id), [followIds, sentenceItems]);
  const {
    currentGroupIndex, setCurrentGroupIndex, currentItemIndex, setCurrentItemIndex, currentItem, shownKey,
  } = useCardNavigation(groups, {
    initialGroupIndex, initialItemIndex, navigationKey, scrollContainerRef: heroScrollRef, sentenceReview: true, sentenceIds,
  });

  const [sentencePage, setSentencePage] = useState<'sentence' | 'analysis'>('sentence');
  const rootRef = useRef<HTMLDivElement>(null);
  const isCommandHeld = useCommandKeyHeld(isMacDesktop);
  const {
    isSentenceAutoPlaying, isSentenceAutoPlayingRef, stopAutoPlay, stopSentenceAutoPlay, autoPlayTimerMinutes,
    cycleTimerDuration, countdownStartedAt, countdownFrozenMs, sentenceGap, sentenceGapRef, cycleGap, sentenceRepeats,
    sentenceRepeatsRef, cycleRepeats, toggleSentenceAutoPlay, sentenceAutoPlayPaused, setSentenceAutoPlayPaused,
    setTimerExpiry, rearmAutoPlay, remainingMs,
  } = useAutoPlay();
  const [showSentenceAutoPlayPanel, setShowSentenceAutoPlayPanel] = useState(false);
  const speechStyle = useSpeechStyle();
  const voiceSource = useVoiceSource();
  const { toast, tryRemember, showRemembered } = useRememberToast();

  const savedSentenceItemsRef = useLatest(savedSentenceItems);
  // Only a word card's example preview looks its saved copy up by text, so the index that normalizes every saved
  // sentence is built when a preview first reads it, once per library change, and a listen or a Got it builds none.
  const savedSentenceIndex = useSavedSentenceIndex(savedSentenceItems);
  const onSaveRef = useLatest(onSave);
  const onPatchItemRef = useLatest(onPatchItem);

  // A saved sentence deleted on another device leaves the run.
  const leavingSentenceIds = useMemo(() => ownSentenceIds(sentenceItems), [sentenceItems]);
  const liveLeavingSentenceIds = useMemo(
    () => liveIdsAmong(leavingSentenceIds, savedSentenceItems),
    [leavingSentenceIds, savedSentenceItems],
  );
  useLeaveGoneItems(leavingSentenceIds, liveLeavingSentenceIds, onRemoveFromView);

  // The sentence's source card.
  const data = currentItem.data;
  const type = currentItem.type;

  // Clamp to the (possibly shrunk-by-deletion) list so the shown card AND the "i / N" counter stay valid
  // even when the local index is briefly stale relative to the latest sentenceItems.
  const sentenceIndex = Math.min(currentGroupIndex, sentenceItems.length - 1);
  const currentSentenceSnapshot = sentenceItems[sentenceIndex] ?? null;

  // An essay lesson follows the sentences this view shows, and ends when it closes. The view's own token keeps a view
  // nested in it (an example sentence opened over a word card) from binding or ending the essay's lesson.
  const viewToken = useRef({}).current;
  useEffect(() => {
    if (currentSentenceSnapshot) {
      noteLessonSentence(viewToken, currentSentenceSnapshot);
      // A catalog line shown is where its collection's list picks up next time. services/catalogPlace hears
      // it as an event rather than being imported: it rides with the catalog tabs, and a module shared by this
      // view and them would split into a chunk of its own, over the core-graph budget.
      window.dispatchEvent(new CustomEvent('dictprop:catalog-line-shown', { detail: currentSentenceSnapshot }));
    }
    // A new copy of the same sentence (a listen, a review) is still the same place in the lesson.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSentenceSnapshot?.data.id]);
  useEffect(() => () => endLesson(viewToken), [viewToken]);
  const { preparedSentenceById, preparingSentenceId, failedSentenceIds, sentencePreloadWindow } = useSentenceEnrichment({
    sentenceItems, sentenceIndex, savedSentenceItemsRef, onPatchItemRef,
  });
  const {
    currentSentence, catalogSentencePreview, catalogPreviewKind, isSentencePreview, examplePreview, sentenceExitLabel,
  } = resolveSentenceUnderReview(
    currentSentenceSnapshot,
    currentSentenceSnapshot ? preparedSentenceById[currentSentenceSnapshot.data.id] : undefined,
    savedSentenceItems,
    text => savedSentenceIndex.byIdentity.get(normalizeSentenceIdentity(text))?.[0],
    sentencePreviewOnly,
  );
  const currentSentenceText = currentSentence ? (currentSentence.data as SentenceData).text : '';
  // A catalog line's lesson offers its favorite bookmark (SentenceActionsRow), whichever sentence catalog
  // the line is from: the line is favorited when its catalog key is among the favorites App read from the
  // library. The favorite acts on the record's data, from which App builds the favorite's draft
  // (catalogFavorites.ts). A themed word opens in this lesson too, and its bookmark toggles the word's notebook
  // favorite (App's handler tells the two apart by the record's catalog).
  const catalogFavoriteKind = catalogPreviewKind === 'real-life' || catalogPreviewKind === 'essay' ||
    catalogPreviewKind === 'rednote' || catalogPreviewKind === 'vocab'
    ? catalogPreviewKind
    : undefined;
  const deletableCatalogKind = catalogFavoriteKind === 'rednote' || catalogFavoriteKind === 'vocab'
    ? catalogFavoriteKind
    : undefined;
  const catalogSentenceData = catalogFavoriteKind
    ? (currentSentence?.data as SentenceData | undefined)
    : undefined;
  const catalogFavorite = !!catalogSentenceData?.catalogSentenceId && !!catalogFavoriteKind &&
    !!catalogFavoriteIds?.has(catalogFavoriteKey(catalogFavoriteKind, catalogSentenceData.catalogSentenceId));
  // A RedNote line's or themed word's lesson also offers its Delete (SentenceActionsRow): the line goes out of the
  // learner's scenes (or the word out of its theme) under the library's undo offer; a favorite saved from it stays, as the learner's own sentence. The
  // plan is the line's own progress record flagged (services/catalogDeletions.ts's model). The record is the run's sentence item, never `currentItem`: that is the sentence's
  // source word card, and writing it under the record's id would turn the record into a word card, losing
  // its schedule and hiding nothing. The destructive guard is the delete's own (useSentenceActions guards
  // the library delete the same way), so a double tap deletes once.
  const lastCatalogDeleteAtRef = useRef(-Infinity);
  const handleDeleteCatalogLine = () => {
    // The live record, not the run's snapshot: a Got it given in this lesson has moved the live one on (its
    // schedule and server revision), and writing the snapshot back would undo that review and send the server
    // a stale revision it refuses, so the deletion would never land.
    const snapshot = currentSentenceSnapshot;
    const record = snapshot
      ? savedSentenceItemsRef.current.find(item => item.data.id === snapshot.data.id && !item.isDeleted) ?? snapshot
      : null;
    const recordData = record?.data as SentenceData | undefined;
    if (!deletableCatalogKind || !record || record.type !== 'sentence' || !onCommitItemChanges) return;
    if (recordData?.catalogKind !== deletableCatalogKind || !recordData.catalogSentenceId) return;
    if (!acceptDestructive(lastCatalogDeleteAtRef, performance.now())) return;
    onCommitItemChanges({
      upserts: [{
        ...record,
        isDeleted: false,
        updatedAt: Date.now(),
        data: { ...recordData, catalogDeleted: true },
      }],
      deleteIds: [],
      message: `Deleted “${stripSentenceMarkers(recordData.text)}”`,
      detailRecordId: record.data.id,
    });
  };
  // A term looked up from the sentence, or from its analysis, carries the sentence, so the search shows it above the
  // term's meanings.
  const searchWithContext = useCallback(
    (term: string) => {
      studySignalsRef.current?.noteLookup(term);
      onSearch(term, { context: currentSentenceText });
    },
    [onSearch, currentSentenceText],
  );
  // A saved word card opened from the sentence counts as a lookup of it in the study signals.
  const openCardFromSentence = useCallback((item: StoredItem) => {
    studySignalsRef.current?.noteCardOpen();
    onOpenCard?.(item);
  }, [onOpenCard]);
  // The enrichment is fetched for the list's copy of the sentence, so its loading and failure go by that id.
  const analysisLoading = !!currentSentenceSnapshot && preparingSentenceId === currentSentenceSnapshot.data.id;
  const analysisState = analysisPlaceholderState({
    hasAnalysis: !!(currentSentence?.data as SentenceData | undefined)?.analysis,
    loading: analysisLoading,
    failed: !!currentSentenceSnapshot && failedSentenceIds.has(currentSentenceSnapshot.data.id),
  });

  // User-attached image for the sentence under review. Base64 → render directly; a marker
  // ('idb:stored'/'server:has_image') → OfflineImage lazy-loads it by id (IDB, then server).
  const sentenceImageUrl = currentSentence ? getItemImageUrl(currentSentence) : undefined;
  const hasSentenceImage = !!sentenceImageUrl;

  // Refs so the key and gesture handlers read fresh sentence state without re-subscribing. A review or a listen
  // writes its updated sentence to currentSentenceRef at once, so the next one builds on it.
  const currentSentenceRef = useRef(currentSentence);
  useEffect(() => { currentSentenceRef.current = currentSentence; });
  const sentenceItemsRef = useLatest<StoredItem[] | undefined>(sentenceItems);
  const currentGroupIndexRef = useLatest(currentGroupIndex);

  const currentSentenceSpeechStyle = currentSentence
    ? (currentSentence.data as SentenceData).preferredSpeechStyle
    : undefined;
  const currentSentenceId = currentSentence?.data.id;

  // Each saved sentence remembers its own last choice. Sentences without one continue using the
  // persisted global fallback, so existing libraries retain their current behaviour until selected.
  useEffect(() => {
    if (currentSentenceSpeechStyle) setTtsStyle(currentSentenceSpeechStyle);
  }, [currentSentenceId, currentSentenceSpeechStyle]);

  // The writes the view makes on its own, the voice a listen or a style choice leaves, go to the sentence's live record
  // (onPatchItem, which leaves a deleted item alone), so they never bring back a sentence deleted on another device. A
  // Real Life or essay line with no record yet gets one from its first listen, as before; a sentence the library
  // doesn't hold gets nothing.
  const writeSentence = useCallback((sentence: StoredItem, patch: (item: StoredItem) => StoredItem | null) => {
    const id = sentence.data.id;
    const write = automaticWrite({
      live: holdsSavedSentence(savedSentenceItemsRef.current, id),
      catalogLine: !!(sentence.data as SentenceData).catalogSentenceId,
    });
    if (write === 'skip') return;
    const updated = patch(sentence);
    if (!updated) return;
    currentSentenceRef.current = updated;
    if (write === 'patch') onPatchItemRef.current(id, patch);
    else onSaveRef.current(updated);
  }, [onPatchItemRef, onSaveRef, savedSentenceItemsRef]);

  const rememberCurrentSentenceSpeechStyle = useCallback((nextStyle: TtsStyle) => {
    const sentence = currentSentenceRef.current;
    if (!sentence || isSentencePreview) return;
    studySignalsRef.current?.noteStyleSwitch();
    const now = Date.now();
    writeSentence(sentence, item => withSpeechStyle(item, nextStyle, now));
  }, [isSentencePreview, writeSentence]);

  // A sentence heard to its end remembers the voice it was heard in. Nothing is written when it already does, so a
  // listen no longer saves and pushes the sentence each time. An unsaved word-card preview is never saved by a
  // listen; a catalog line, with its stable progress identity, is: its first listen creates its record.
  const handleListened = useCallback((sentence: StoredItem) => {
    studySignalsRef.current?.noteListen(sentence.data.id);
    const style = getTtsStyle();
    const now = Date.now();
    writeSentence(sentence, item => withSpeechStyle(item, style, now));
  }, [writeSentence]);

  // The bottom row goes by the sentence's reviews, not by whether it has a record, so a first listen that creates a
  // catalog line's record changes nothing on screen. Its memory shows from the first review on.
  const sentenceRow = sentenceRowState({
    catalog: catalogSentencePreview,
    preview: isSentencePreview,
    totalReviews: currentSentence?.srs?.totalReviews ?? 0,
  });
  const sentenceMastery = sentenceRow.showStats && currentSentence?.srs
    ? SRSAlgorithm.getMasteryLevel(currentSentence.srs)
    : null;
  const sentenceMasteryColors = sentenceMastery ? getMasteryColors(sentenceMastery.color) : null;
  // The run's counters, recounted when a review or a sync changes its sentences, so swiping through it never changes
  // them: what's left to review (never reviewed or due) and what's memorized (reviewed and not due). An example's
  // preview, which has no list to count, shows neither (examplePreview).
  const { sentenceMemorizedCount, sentenceReviewPill } = useMemo(() => {
    const now = Date.now();
    return { sentenceMemorizedCount: memorizedCount(sentenceItems, now), sentenceReviewPill: lessonReviewPill(sentenceItems, now) };
  }, [sentenceItems]);

  // A catalog line takes a picture whether or not it has a record yet (attaching one creates it), so the attach button
  // doesn't appear with the first listen. An unsaved example isn't in the library, so it takes none: the button is
  // hidden and a paste is ignored.
  const takesPicture = !!currentSentence && (!isSentencePreview || catalogSentencePreview);
  const {
    showImagePanel, setShowImagePanel, imageUploading, imageDragOver, setImageDragOver, imageError, setImageError,
    imageReloadTick, attachImageFromFile, pasteImageFromSystemClipboard,
  } = useSentenceImageAttach({
    currentSentenceRef,
    onAttachImage: takesPicture ? onAttachImage : undefined,
    interactionLocked,
  });
  const { sentenceCopy, handleCopySentence } = useSentenceCopy(currentSentenceRef);

  const title = type === 'phrase' ? (data as SearchResult).query : (data as VocabCard).word;

  // Warm the CURRENT sentence's audio + word timings so a double-click / Enter seek is reliable.
  // ensureTimings also kicks off background generation if this sentence has no timings yet (whisper
  // cold-start is ~a minute) so they're ready by the time the user goes to seek.
  // A sentence with its own recording (a RedNote line's) warms the file instead, in the Original voice
  // source: it plays the recording, so no TTS clip is fetched or generated for it, and no timings are
  // chased for a clip it won't use. In the TTS source the recording is not played, so the clip and its
  // timings are warmed like any other sentence's.
  const currentAudioUrl = (currentSentence?.data as SentenceData | undefined)?.audioUrl;
  useEffect(() => {
    if (!currentSentenceText) return;
    if (currentAudioUrl && voiceSource === 'original') { prefetchAudioFiles([currentAudioUrl]); return; }
    prefetchTTS([currentSentenceText]);
    ensureTimings(currentSentenceText);
  }, [currentSentenceText, currentAudioUrl, speechStyle, voiceSource]);

  // Aggressively stage the next five sentence cards while the learner is reading the current one, each in the voice it
  // will play in: its own, else the one the sentence before it leaves (as the style effect above sets them).
  // Audio (including word timings) is persisted in the dedicated IDB cache; their pictures are warmed below.
  // A card with its own recording stages the file instead of a TTS clip in the Original source, as the
  // current one does above; in the TTS source its clip is staged like any other's.
  useEffect(() => {
    if (sentencePreloadWindow.length <= 1) return;
    let style = getTtsStyle();
    const entries: { text: string; style: TtsStyle }[] = [];
    const files: string[] = [];
    for (const item of sentencePreloadWindow.slice(1)) {
      const sentence = item.data as SentenceData;
      style = sentence.preferredSpeechStyle ?? style;
      if (!sentence.text) continue;
      if (sentence.audioUrl && voiceSource === 'original') files.push(sentence.audioUrl);
      else entries.push({ text: sentence.text, style });
    }
    const warm = () => { void preloadAudio(entries); prefetchAudioFiles(files); };
    warm();
    // A failed warm-up is retried as soon as a flaky connection comes back, even if the learner has
    // stayed on the same sentence throughout the outage.
    window.addEventListener('online', warm);
    return () => window.removeEventListener('online', warm);
  }, [sentencePreloadWindow, speechStyle, voiceSource]);

  // The next five sentences, whose pictures are decoded ahead so each paints on its first frame.
  const upcomingItems = useMemo(() => sentencePreloadWindow.slice(1), [sentencePreloadWindow]);
  useWarmImages(upcomingItems, onLazyLoadImage);

  // The settings button only opens or closes its panel; auto-play starts from the panel's Start.
  const handleSentenceSettingsButton = useCallback(() => {
    setShowSentenceAutoPlayPanel(open => !open);
  }, []);
  const startSentenceAutoPlayFromPanel = useCallback(() => {
    if (!isSentenceAutoPlaying) toggleSentenceAutoPlay();
    setShowSentenceAutoPlayPanel(false);
  }, [isSentenceAutoPlaying, toggleSentenceAutoPlay]);

  // What sentence auto-play preloads (see SessionPreload): the sentences it can reach in the time left, from the one on
  // screen, in the voices they'll play in, and their pictures. A click on Original, Natural, Clear or Casual plans them again.
  const preloadPlan = useAutoplayPreloadPlan({
    active: isSentenceAutoPlaying,
    getCards: () => preloadCards(sentenceItemsRef.current ?? [], true),
    position: sentenceIndex,
    timerMinutes: autoPlayTimerMinutes,
    repeats: sentenceRepeats,
    gapMs: sentenceGap,
    cardGapMs: sentenceGap,
    remainingMs,
  });

  // Auto-play's pause for the taps and keys below, which are set up before its reader (whose listens they count).
  const autoPlayControlsRef = useRef<AutoPlayReaderControls | null>(null);
  const {
    noteListened, readCurrentSentence, toggleSentencePlayback, handleSpace, playFromWordOffset, handleEnterFromSelection,
    goToSentence,
  } = useSentencePlayback({
    currentSentenceRef, sentenceItemsRef, currentGroupIndexRef, isSentenceAutoPlayingRef, stopAutoPlay,
    startAutoPlay: toggleSentenceAutoPlay, autoPlayRef: autoPlayControlsRef, setCurrentGroupIndex, setCurrentItemIndex,
    onListened: handleListened,
  });

  const autoPlayReader = useAutoPlayReader({
    active: isSentenceAutoPlaying,
    stop: stopSentenceAutoPlay,
    repeatsRef: sentenceRepeatsRef,
    gapRef: sentenceGapRef,
    groups,
    currentGroupIndex,
    currentItemIndex,
    setCurrentGroupIndex,
    setCurrentItemIndex,
    currentGroupIndexRef,
    shownKey,
    currentItem,
    sentenceReview: true,
    sentenceItemsRef,
    readCard: () => ({
      texts: [stripSentenceMarkers(currentSentenceText)].filter(Boolean),
      title: stripSentenceMarkers(currentSentenceText || ''),
      artist: (currentSentence?.data as SentenceData)?.sourceWord || 'DictProp',
      audioUrls: [(currentSentence?.data as SentenceData)?.audioUrl],
    }),
    onRoundListened: noteListened,
    onPausedChange: setSentenceAutoPlayPaused,
    setTimerExpiry,
    rearm: rearmAutoPlay,
  });
  useLayoutEffect(() => { autoPlayControlsRef.current = autoPlayReader; }, [autoPlayReader]);

  // Natural, Clear or Casual, clicked: auto-play reads its sentence again in the new voice, keeping its count of repeats (paused,
  // it stays paused); otherwise what was playing or loading starts again from the top in the new voice. The engine
  // has already stopped it; a programmatic change of style (moving to a sentence with its own voice) never replays.
  // The replay passes no recording: the click chose a TTS style, so the sentence is read in it.
  const handleStyleClicked = useCallback((_style: TtsStyle, before: PlaybackState) => {
    if (isSentenceAutoPlayingRef.current) { autoPlayReader.restartRead(); return; }
    if (styleChangeReplay(before.status) !== 'replay' || !before.text) return;
    const sentence = currentSentenceRef.current;
    const shown = sentence ? stripSentenceMarkers((sentence.data as SentenceData).text || '').trim() : '';
    if (sentence && before.text === shown) speakNatural(shown, { allowDownload: true, onEnd: () => noteListened(sentence.data.id) });
    else speakNatural(before.text, { allowDownload: true }); // one of the source card's examples (Cmd/Ctrl+1–4)
  }, [isSentenceAutoPlayingRef, autoPlayReader, noteListened]);

  // Original, clicked: the same again, in the sentence's own recording — auto-play reads its sentence
  // again (its reader passes the recording, which the engine now takes), and a read under way starts
  // again from the top, the current sentence with its recording, so it is heard as the original it is.
  const handleSourceClicked = useCallback((_source: VoiceSource, before: PlaybackState) => {
    if (isSentenceAutoPlayingRef.current) { autoPlayReader.restartRead(); return; }
    if (styleChangeReplay(before.status) !== 'replay' || !before.text) return;
    const sentence = currentSentenceRef.current;
    const shown = sentence ? stripSentenceMarkers((sentence.data as SentenceData).text || '').trim() : '';
    if (sentence && before.text === shown) {
      const audioUrl = (sentence.data as SentenceData).audioUrl;
      speakNatural(shown, { allowDownload: true, ...(audioUrl ? { audioUrl } : {}), onEnd: () => noteListened(sentence.data.id) });
    } else speakNatural(before.text, { allowDownload: true }); // one of the source card's examples (Cmd/Ctrl+1–4)
  }, [isSentenceAutoPlayingRef, autoPlayReader, noteListened]);

  // Fresh ref to the source card so the Cmd/Ctrl+1–4 readers read current data without re-subscribing.
  const currentItemRef = useLatest(currentItem);

  const { speakSentenceAt } = useExampleSpeech({
    currentItemRef, isSentenceAutoPlayingRef, sentenceReview: true, stopAutoPlay,
  });

  // Arrow keys: ←/→ for the two pages and ↑/↓ for sentence navigation. Page changes deliberately leave the
  // shared speech session untouched.
  const navLeft = useCallback(() => setSentencePage('sentence'), []);
  const navRight = useCallback(() => setSentencePage('analysis'), []);
  // A move the learner makes (an arrow key, a swipe), told to the study signals so the exposure it ends is labelled by
  // its direction even while auto-play is on or paused.
  const goToSentenceByLearner = useCallback((nextIndex: number) => {
    const from = currentGroupIndexRef.current;
    const last = (sentenceItemsRef.current?.length ?? 0) - 1;
    const to = Math.max(0, Math.min(nextIndex, last));
    // Only a move that changes the sentence: Up on the first one leaves no mark for auto-play's next move to wear.
    if (to !== from) studySignalsRef.current?.noteManualMove(to > from ? 'next' : 'prev');
    goToSentence(nextIndex);
  }, [goToSentence, currentGroupIndexRef, sentenceItemsRef]);
  const navUp = useCallback(() => goToSentenceByLearner(currentGroupIndexRef.current - 1), [goToSentenceByLearner, currentGroupIndexRef]);
  const navDown = useCallback(() => goToSentenceByLearner(currentGroupIndexRef.current + 1), [goToSentenceByLearner, currentGroupIndexRef]);

  // Sentence review's auto-play is locked on, so leaving it opens the panel with its Stop button.
  const requestSentenceExit = useCallback(() => {
    if (isSentenceAutoPlaying) {
      setShowSentenceAutoPlayPanel(true);
      return;
    }
    onClose();
  }, [isSentenceAutoPlaying, onClose]);

  // Stop any playback when the view closes (covers a manual read still going at close time).
  useEffect(() => () => { stopCurrent(); }, []);

  // Escape closes one thing at a time: an open panel, the analysis page, then the view. A search sheet or
  // dialog above the view takes Escape first.
  useEscapeLayer(() => {
    if (showImagePanel) {
      setShowImagePanel(false);
    } else if (showSentenceAutoPlayPanel) {
      setShowSentenceAutoPlayPanel(false);
    } else if (sentencePage === 'analysis') {
      setSentencePage('sentence');
    } else {
      requestSentenceExit();
    }
  }, CARD_VIEW_LAYER, !interactionLocked);

  // Keyboard navigation. Cmd+S saves nothing here (the card behind the sentence is its source word), but the
  // hook still keeps it from opening the browser's Save dialog. A sheet or dialog above the view has the keys.
  useKeyboardNavigation({
    onArrowLeft: navLeft,
    onArrowRight: navRight,
    onArrowUp: navUp,
    onArrowDown: navDown,
    onEnter: handleEnterFromSelection,
    guard: () => isDialogAboveCardView(rootRef.current),
    enabled: !interactionLocked,
  });

  usePassKeysToFocusedControl(!interactionLocked);

  // A two-finger sideways swipe on a trackpad flips between the sentence and its analysis, once per swipe, as ←/→ do:
  // it never leaves the view, and scrolling up and down is left alone. The analysis page lies inside the root, so its
  // swipes count too.
  useWheelNavigation({
    containerRef: rootRef,
    onScrollLeft: navLeft,
    onScrollRight: navRight,
    threshold: 80,
    enabled: !interactionLocked,
  });

  // Study signals and Learn later are for the learner's own saved sentences: not an unsaved example, nor a Real Life or
  // essay line.
  const ownSentence = currentSentence && !isSentencePreview && isOwnSentence(currentSentence) ? currentSentence : null;
  // Learn later: this device's stars (services/learnLater.ts), outside item data, read from the server as the lesson
  // opens and as the connection comes back, with what's waiting here sent then.
  useSyncExternalStore(subscribeLearnLater, learnLaterVersion, learnLaterVersion);
  const learnLater = !!ownSentence && !!learnLaterUserId && learnLaterState(learnLaterUserId, ownSentence.data.id).starred;
  useEffect(() => {
    if (!learnLaterUserId) return;
    void syncLearnLater(learnLaterUserId);
    // Reconnecting, or coming back to the app, reads the other devices' stars again and sends what waits here.
    const onOnline = () => { void syncLearnLater(learnLaterUserId); };
    const onVisible = () => { if (document.visibilityState === 'visible') onOnline(); };
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [learnLaterUserId]);
  // The star acts on what it shows, the sentence and its state together: a tap on an empty star stars the sentence on
  // screen, even if another tab starred it a moment ago and this one hasn't heard yet, or auto-play is mid-move.
  const shownLearnLaterRef = useLatest({ id: ownSentence?.data.id, starred: learnLater });
  const handleToggleLearnLater = useCallback(() => {
    const shown = shownLearnLaterRef.current;
    if (!shown.id || !learnLaterUserId) return;
    const on = !shown.starred;
    if (!setLearnLater(learnLaterUserId, shown.id, on)) return;
    studySignalsRef.current?.noteLearnLater(shown.id, on);
    void flushLearnLater(learnLaterUserId);
  }, [learnLaterUserId, shownLearnLaterRef]);

  const studySignals = useStudySignals({
    userId: studyUserId,
    sentence: ownSentence,
    sessionId: reviewSessionId,
    from: studySource,
    position: sentenceIndex + 1,
    runLength: sentenceItems.length,
    analysisOpen: sentencePage === 'analysis',
    learnLater,
    learnLaterKnown: learnLaterKnown(learnLaterUserId),
    autoPlaying: isSentenceAutoPlaying,
    autoPlayingRef: isSentenceAutoPlayingRef,
    rootRef,
    isCovered: () => interactionLocked || isDialogAboveCardView(rootRef.current),
  });
  useLayoutEffect(() => { studySignalsRef.current = studySignals; });


  const { handleDeleteItem, handleResetSRS, handleRemember } = useSentenceActions({
    currentSentence, currentSentenceRef, isSentencePreview, catalogSentencePreview, onSave, onDelete, onResetSRS,
    onUpdateSRS, tryRemember, showRemembered, reviewSessionId, onGotIt: studySignals.noteGotIt,
  });

  // On a laptop, a phrase selected in the sentence and Cmd/Ctrl-clicked inside the selection looks itself up whole.
  const selectionLookup = useSelectionLookup({ findSaved, onOpenCard: onOpenCard && openCardFromSentence, onSearch: searchWithContext });

  const {
    onContentTouchStart, onContentTouchEnd, handleMobileWordTouchStart, handleSentenceWordClickCapture,
    handleDoubleClick, handleSentenceSurfaceClick,
  } = useSentenceGestures({
    rootRef, heroScrollRef, isMobile, sentencePage, setSentencePage, isSentenceAutoPlayingRef, setShowSentenceAutoPlayPanel,
    onClose, currentGroupIndexRef, goToSentence: goToSentenceByLearner, handleRemember, toggleSentencePlayback, playFromWordOffset,
    lookUpSelection: selectionLookup.lookUpSelection,
  });

  useSentenceShortcuts({
    enabled: !interactionLocked,
    rootRef,
    title,
    speakSentenceAt,
    readCurrentSentence,
    isSentencePreview,
    catalogSentencePreview,
    handleRemember,
    handleResetSRS,
    handleDeleteItem,
    onSpace: handleSpace,
    handleToggleLearnLater: ownSentence && learnLaterUserId ? handleToggleLearnLater : undefined,
  });

  // The hero's props, shared by its two layouts (beside an attached picture, or on its own).
  const heroProps: Omit<ComponentProps<typeof SentenceHero>, 'layout'> | null = currentSentence ? {
    text: currentSentenceText,
    sourceWord: (currentSentence.data as SentenceData).sourceWord,
    connectedIpa: connectedSpeechIpa((currentSentence.data as SentenceData).analysis),
    findSaved,
    onOpenCard: onOpenCard && openCardFromSentence,
    onSearchWord: searchWithContext,
    commandHeld: isCommandHeld,
    onWordTouchStartCapture: isMobile ? handleMobileWordTouchStart : undefined,
    onWordClickCapture: handleSentenceWordClickCapture,
    onSentencePointerDownCapture: isMobile ? undefined : selectionLookup.onPointerDownCapture,
    onListened: () => noteListened(currentSentence.data.id),
    // During auto-play the speaker pauses and resumes auto-play, between reads too.
    onSpeakerToggle: isSentenceAutoPlaying ? autoPlayReader.togglePause : undefined,
    copyState: sentenceCopy,
    onCopy: () => { void handleCopySentence(); },
  } : null;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 bg-slate-50 flex flex-col shadow-2xl"
    >
      {/* The banner — the saved sentence's "card header": back, the sentence + natural-voice
          speaker, position, and the complete memorization/statistics row. Sits above the scroll area. Its bottom
          padding keeps the row's buttons out of a phone's home-indicator strip. */}
      {currentSentence && (
        <div
          className={`bg-white border-b border-slate-200 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-sm flex-1 flex flex-col min-h-0`}
          style={{ touchAction: 'manipulation' }}
          onTouchStart={onContentTouchStart}
          onTouchEnd={onContentTouchEnd}
          onClick={handleSentenceSurfaceClick}
          onDoubleClick={handleDoubleClick}
        >
          <div className={`mx-auto w-full ${hasSentenceImage ? 'max-w-3xl lg:max-w-6xl xl:max-w-[1400px]' : 'max-w-3xl'} flex-1 flex flex-col min-h-0`}>
            {/* Row 1: back + position */}
            <SentenceHeaderRow
              autoPlaying={isSentenceAutoPlaying}
              exitLabel={exitLabelOverride ?? sentenceExitLabel}
              onExit={requestSentenceExit}
              onOpenAnalysis={() => setSentencePage('analysis')}
              loadingLesson={analysisLoading}
              position={sentenceIndex + 1}
              total={sentenceItems.length}
              reviewPill={examplePreview ? null : sentenceReviewPill}
            />

            {/* Row 2: the sentence — the hero, filling the page and centered in it. */}
            <div ref={heroScrollRef} className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col">
              <div className="my-auto w-full py-4">
                {hasSentenceImage ? (
                  /* Attached image → responsive side-by-side: image left / sentence right on md+, image
                     stacked on top on phones. On laptops (lg+) the column breaks out wider and the image
                     grows to half-width / taller so it can fill ~half the screen; height-bounded elsewhere. */
                  <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6 lg:gap-10 max-w-5xl lg:max-w-none mx-auto w-full px-1">
                    <div data-sentence-image className="w-full md:w-2/5 lg:w-1/2 md:shrink-0 flex justify-center">
                      <div className="w-full max-w-md md:max-w-none rounded-2xl overflow-hidden bg-slate-100 shadow-sm flex items-center justify-center">
                        <OfflineImage
                          key={`${currentSentence.data.id}:${imageReloadTick[currentSentence.data.id] ?? 0}`}
                          src={sentenceImageUrl}
                          itemId={currentSentence.data.id}
                          alt="Attached image for this sentence"
                          onMissing={onLazyLoadImage}
                          className="w-full h-auto max-h-[32vh] md:max-h-[52vh] lg:max-h-[70vh] object-contain"
                          fallbackClassName="w-full aspect-[4/3]"
                        />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      {heroProps && <SentenceHero layout="split" {...heroProps} />}
                    </div>
                  </div>
                ) : (
                  /* No image → the original centered full-width hero, unchanged. */
                  heroProps && <SentenceHero layout="centered" {...heroProps} />
                )}
              </div>
            </div>

            {/* Row 3: memorization stats + actions */}
            <SentenceActionsRow
              srs={currentSentence.srs}
              mastery={sentenceMastery}
              masteryColors={sentenceMasteryColors}
              memorizedCount={examplePreview ? null : sentenceMemorizedCount}
              preview={isSentencePreview}
              catalog={catalogSentencePreview}
              onSaveSentence={onSaveSentence ? () => {
                const sentence = currentSentence.data as SentenceData;
                onSaveSentence(sentence.text, sentence.sourceWord, sentence.sourceSense, sentence);
              } : undefined}
              onReset={sentenceRow.showReset ? handleResetSRS : undefined}
              onDelete={handleDeleteItem}
              learnLater={learnLater}
              onToggleLearnLater={ownSentence && learnLaterUserId ? handleToggleLearnLater : undefined}
              catalogFavorite={catalogFavorite}
              onToggleCatalogFavorite={catalogSentenceData && onToggleCatalogFavorite
                ? () => onToggleCatalogFavorite(catalogSentenceData)
                : undefined}
              onDeleteCatalogLine={deletableCatalogKind && catalogSentenceData && onCommitItemChanges
                ? handleDeleteCatalogLine
                : undefined}
              catalogLineNoun={deletableCatalogKind === 'vocab' ? 'word' : 'line'}
            />
          </div>
        </div>
      )}
      {currentSentence && (
        <SentenceAnalysisView
          sentence={currentSentence.data as SentenceData}
          position={sentenceIndex + 1}
          total={sentenceItems.length}
          visible={sentencePage === 'analysis'}
          analysisState={analysisState}
          onBack={() => setSentencePage('sentence')}
          onSearch={searchWithContext}
          onRemember={isSentencePreview && !catalogSentencePreview ? undefined : handleRemember}
          onTouchStart={onContentTouchStart}
          onTouchEnd={onContentTouchEnd}
          onClick={handleSentenceSurfaceClick}
          onDoubleClick={handleDoubleClick}
        />
      )}

      {/* Auto-play's preload; its progress shows in the notice stack. */}
      <SessionPreload active={isSentenceAutoPlaying} plan={preloadPlan} onLazyLoadImage={onLazyLoadImage} />

      {/* The one settings button: voice, auto-play and the sentence's picture, in its panel. */}
      <SentencePlaybackControls
        onSpeechStyleChange={rememberCurrentSentenceSpeechStyle}
        onStyleClicked={handleStyleClicked}
        onSourceClicked={handleSourceClicked}
        autoPlaying={isSentenceAutoPlaying}
        paused={sentenceAutoPlayPaused}
        onSettingsButton={handleSentenceSettingsButton}
        showPanel={showSentenceAutoPlayPanel}
        onClosePanel={() => setShowSentenceAutoPlayPanel(false)}
        onStart={startSentenceAutoPlayFromPanel}
        onResume={autoPlayReader.resume}
        countdownStartedAt={countdownStartedAt}
        countdownFrozenMs={countdownFrozenMs}
        timerMinutes={autoPlayTimerMinutes}
        onCycleTimer={cycleTimerDuration}
        repeats={sentenceRepeats}
        onCycleRepeats={cycleRepeats}
        gap={sentenceGap}
        onCycleGap={cycleGap}
        onStop={() => { stopSentenceAutoPlay(); setShowSentenceAutoPlayPanel(false); }}
        onAttachImage={takesPicture ? () => { setShowSentenceAutoPlayPanel(false); setShowImagePanel(true); } : undefined}
        onPasteImage={takesPicture ? () => { setShowSentenceAutoPlayPanel(false); void pasteImageFromSystemClipboard(); } : undefined}
        hasImage={hasSentenceImage}
      />
      {/* The Remembered! confirmation, shown only while the sentence it confirms is on screen */}
      {toast && toast.id === currentSentence?.data.id && <RememberToast intervalDays={toast.intervalDays} />}

      {/* Paste / drop / pick panel — mirrors the bottom-right AI-search input overlay. The card is
          focusable + data-image-panel so an in-panel ⌘V lands on onPaste (the window listener is the
          primary path). */}
      {takesPicture && showImagePanel && (
        <SentenceImagePanel
          hasImage={hasSentenceImage}
          uploading={imageUploading}
          dragOver={imageDragOver}
          onDragOverChange={setImageDragOver}
          error={imageError}
          onError={setImageError}
          onClose={() => setShowImagePanel(false)}
          attach={attachImageFromFile}
        />
      )}

    </div>
  );
}
