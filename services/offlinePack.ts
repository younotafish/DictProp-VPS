import type { SearchResult, SentenceData, StoredItem, VocabCard } from '../types';
import { runPool } from '../server/src/shared/pool';
import { warmClips, type WarmEntry } from './audio/clipWarmers';
import { getTtsStyle, TTS_STYLES, type TtsStyle } from './ttsSettings';

/**
 * "Download for offline", after the pictures (hooks/useOfflineImages): everything else a study day off the network
 * needs, fetched up front.
 *
 * - Speech: the clip of every saved sentence the learner studies (Sentences, Today, RedNote and Word Topics
 *   favorites, catalog lines they have records for), in the voice it is read in; the examples of the cards due in
 *   the next two weeks, as Card review reads them; and the catalog lines read by a TTS voice (RedNote lines with no
 *   recording of their own, Word Topics examples). Clips the server lacks are generated first. They land in the
 *   same IndexedDB clip store playback reads (services/audio/clipWarmers.ts).
 * - Catalog media: every RedNote frame and recording and every Word Topics picture, listed by the build in
 *   catalog-offline.json, stored in the Cache Storage the service worker answers those paths from (public/sw.js).
 *
 * Words themselves are said by the system voice, which needs no download. Reviews made offline already wait in the
 * review outbox, and the library itself is on the device. Loaded through services/libraryTools, never at launch.
 */

/** The service worker's catalog cache (public/sw.js CATALOG): the two must keep one name. */
export const CATALOG_CACHE = 'catalog-media-v1';
/** How far ahead the cards whose examples are fetched may fall due. */
export const CARD_EXAMPLES_AHEAD_MS = 14 * 24 * 60 * 60 * 1000;
/** Sentences warmed per request to the server, so a library's thousands of clips go as bounded batches. */
const SPEECH_BATCH = 150;
const MEDIA_CONCURRENCY = 6;

export type OfflineStage = 'speech' | 'scenes';

export interface OfflinePackProgress {
  stage: OfflineStage;
  done: number;
  total: number;
  failed: number;
}

export interface OfflinePackResult {
  clips: number;
  files: number;
  failed: number;
  /** The catalog manifest couldn't be had, so the catalog's files weren't fetched. */
  catalogUnavailable: boolean;
  /** The device's storage in use once done, when the browser says. */
  usageBytes?: number;
}

export interface CatalogOfflineManifest {
  version: 1;
  files: string[];
  bytes: number;
  speech: string[];
}

const styleOf = (data: SentenceData, fallback: TtsStyle): TtsStyle =>
  data.preferredSpeechStyle && TTS_STYLES.includes(data.preferredSpeechStyle) ? data.preferredSpeechStyle : fallback;

/** A card's first two examples, as Card review reads them (markers are stripped by the warm-up). */
const cardExamples = (item: StoredItem): string[] => {
  if (item.type === 'vocab') return ((item.data as VocabCard).examples ?? []).slice(0, 2);
  if (item.type === 'phrase') {
    return ((item.data as SearchResult).vocabs ?? []).flatMap(vocab => (vocab.examples ?? []).slice(0, 2));
  }
  return [];
};

/**
 * The sentences whose clips the pack fetches, each in the voice it's read in: every live saved sentence that has no
 * recording of its own, the examples of live cards due within `aheadMs` of `now`, and the catalog's TTS-read lines.
 */
export function offlineSpeechEntries(
  items: readonly StoredItem[],
  catalogSpeech: readonly string[],
  now: number,
  style: TtsStyle = getTtsStyle(),
  aheadMs: number = CARD_EXAMPLES_AHEAD_MS,
): WarmEntry[] {
  const entries: WarmEntry[] = [];
  for (const item of items) {
    if (item.isDeleted) continue;
    if (item.type === 'sentence') {
      const data = item.data as SentenceData;
      if (data.catalogDeleted || data.audioUrl || !data.text) continue;
      entries.push({ text: data.text, style: styleOf(data, style) });
    } else if (!item.isArchived && (item.srs?.nextReview ?? 0) <= now + aheadMs) {
      for (const example of cardExamples(item)) if (example) entries.push({ text: example, style });
    }
  }
  for (const text of catalogSpeech) entries.push({ text, style });
  return entries;
}

/** Reads the build's catalog manifest; null when it can't be had (offline, or a dev server without one). */
async function loadManifest(fetchImpl: typeof fetch): Promise<CatalogOfflineManifest | null> {
  try {
    const response = await fetchImpl('/catalog-offline.json', { cache: 'no-cache' });
    if (!response.ok) return null;
    const manifest = await response.json() as CatalogOfflineManifest;
    return manifest?.version === 1 && Array.isArray(manifest.files) ? manifest : null;
  } catch {
    return null;
  }
}

export interface OfflinePackDeps {
  fetch: typeof fetch;
  openCache: () => Promise<Cache>;
  warm: typeof warmClips;
}

const defaultDeps = (): OfflinePackDeps => ({
  fetch: (...args) => fetch(...args),
  openCache: () => caches.open(CATALOG_CACHE),
  warm: warmClips,
});

/**
 * Fetches the catalog's files into the catalog cache, skipping the ones already there. Each file is stored only
 * once it has arrived whole; one that fails counts as failed and is tried again by the next download.
 */
export async function downloadCatalogMedia(
  files: readonly string[],
  report: (done: number, total: number, failed: number) => void,
  signal: AbortSignal,
  deps: Pick<OfflinePackDeps, 'fetch' | 'openCache'>,
): Promise<{ stored: number; failed: number }> {
  const cache = await deps.openCache();
  const cached = new Set((await cache.keys()).map(request => new URL(request.url).pathname));
  const missing = files.filter(path => !cached.has(path));
  let done = 0;
  let stored = 0;
  let failed = 0;
  report(0, missing.length, 0);
  await runPool(missing, MEDIA_CONCURRENCY, async path => {
    try {
      const response = await deps.fetch(path, { signal });
      if (response.ok && !(response.headers.get('content-type') || '').includes('text/html')) {
        await cache.put(path, response);
        stored += 1;
      } else {
        failed += 1;
      }
    } catch {
      if (!signal.aborted) failed += 1;
    }
    done += 1;
    report(done, missing.length, failed);
  }, signal);
  return { stored, failed };
}

/**
 * Runs the pack's speech and catalog stages over `items` (the library as it is now), reporting each stage's
 * progress. Stopping (`signal`) ends it after the work under way; what arrived stays.
 */
export async function runOfflinePack(
  items: readonly StoredItem[],
  report: (progress: OfflinePackProgress) => void,
  signal: AbortSignal,
  deps: OfflinePackDeps = defaultDeps(),
): Promise<OfflinePackResult> {
  // Ask the browser to keep this storage, so a full disk doesn't quietly evict it while away (best-effort).
  try { await navigator.storage?.persist?.(); } catch { /* not offered */ }

  const manifest = await loadManifest(deps.fetch);
  const entries = offlineSpeechEntries(items, manifest?.speech ?? [], Date.now());

  // Speech, in bounded batches: each warm-up checks the device first, has the server generate what it lacks, and
  // stores the clips; the stage's count is over the batches' sentences.
  let clipsDone = 0;
  report({ stage: 'speech', done: 0, total: entries.length, failed: 0 });
  for (let start = 0; start < entries.length && !signal.aborted; start += SPEECH_BATCH) {
    const batch = entries.slice(start, start + SPEECH_BATCH);
    await deps.warm(batch, { generate: true, signal }).catch(() => {});
    clipsDone += batch.length;
    report({ stage: 'speech', done: Math.min(clipsDone, entries.length), total: entries.length, failed: 0 });
  }

  let media = { stored: 0, failed: 0 };
  if (!signal.aborted && manifest) {
    media = await downloadCatalogMedia(
      manifest.files,
      (done, total, failed) => report({ stage: 'scenes', done, total, failed }),
      signal,
      deps,
    );
  }

  let usageBytes: number | undefined;
  try { usageBytes = (await navigator.storage?.estimate?.())?.usage; } catch { /* not offered */ }
  return { clips: entries.length, files: media.stored, failed: media.failed, catalogUnavailable: !manifest, usageBytes };
}

/** What the pack's last pill says: what is ready, what failed, and the storage it all takes. */
export function describeOfflinePackResult(result: OfflinePackResult, pictures: { saved: number; failed: number }): string {
  const parts = [`${pictures.saved.toLocaleString()} new pictures`, `${result.clips.toLocaleString()} clips checked`];
  if (!result.catalogUnavailable) parts.push(`${result.files.toLocaleString()} RedNote & word files`);
  const failed = result.failed + pictures.failed;
  const usage = result.usageBytes ? ` · ${Math.round(result.usageBytes / 1_000_000).toLocaleString()} MB on this device` : '';
  const head = failed ? `Offline pack done · ${failed} couldn\u2019t download — run it again` : 'Ready for offline';
  const tail = result.catalogUnavailable ? ' · RedNote files unavailable here' : '';
  return `${head}: ${parts.join(', ')}${usage}${tail}`;
}
