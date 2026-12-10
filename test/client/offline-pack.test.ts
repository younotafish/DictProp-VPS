import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SRSData, StoredItem } from '../../types.ts';
import {
  CARD_EXAMPLES_AHEAD_MS, describeOfflinePackResult, downloadCatalogMedia, offlineSpeechEntries, runOfflinePack,
  type OfflinePackDeps, type OfflinePackProgress,
} from '../../services/offlinePack.ts';
import { buildCatalogOfflineManifest } from '../../vite.config.ts';
import { readRepoFile } from '../support/paths.ts';

// "Download for offline" after its pictures (services/offlinePack): which clips it fetches, how it fills the
// catalog cache the service worker reads, and the manifest the build writes for it.

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const srs = (nextReview: number) => ({ nextReview, totalReviews: 1 }) as SRSData;

const sentence = (id: string, data: Record<string, unknown>, extra: Partial<StoredItem> = {}): StoredItem => ({
  type: 'sentence', savedAt: 0, srs: srs(0), data: { id, text: `Text ${id}.`, sourceWord: 'x', ...data }, ...extra,
} as StoredItem);
const card = (id: string, nextReview: number, extra: Partial<StoredItem> = {}): StoredItem => ({
  type: 'vocab', savedAt: 0, srs: srs(nextReview), data: { id, word: id, examples: [`${id} one.`, `${id} two.`, `${id} three.`] }, ...extra,
} as unknown as StoredItem);

test('speech covers every live sentence in its own voice, due cards’ first two examples, and the catalog’s lines', () => {
  const entries = offlineSpeechEntries([
    sentence('mine', { preferredSpeechStyle: 'casual' }),
    sentence('plain', {}),
    sentence('recorded', { audioUrl: '/rednote-audio/a/01.mp3' }),
    sentence('gone', {}, { isDeleted: true }),
    sentence('hidden', { catalogDeleted: true }),
    card('soon', NOW + DAY),
    card('later', NOW + CARD_EXAMPLES_AHEAD_MS + DAY),
    card('shelved', NOW, { isArchived: true }),
  ], ['A catalog line.'], NOW, 'natural');
  assert.deepEqual(entries, [
    { text: 'Text mine.', style: 'casual' },
    { text: 'Text plain.', style: 'natural' },
    { text: 'soon one.', style: 'natural' },
    { text: 'soon two.', style: 'natural' },
    { text: 'A catalog line.', style: 'natural' },
  ]);
});

/** A Cache Storage stand-in holding paths. */
function memoryCache(initial: string[] = []) {
  const stored = new Map<string, string>(initial.map(path => [path, 'old']));
  const cache = {
    keys: async () => [...stored.keys()].map(path => new Request(`https://dictprop.online${path}`)),
    put: async (path: string, response: Response) => { stored.set(path, await response.text()); },
  } as unknown as Cache;
  return { cache, stored };
}

test('catalog media skips what the cache holds, stores what arrives whole, and counts failures', async () => {
  const { cache, stored } = memoryCache(['/rednote/a/01.webp']);
  const fetched: string[] = [];
  const fetchImpl = (async (path: string) => {
    fetched.push(path);
    if (path.endsWith('02.webp')) return new Response('frame', { headers: { 'content-type': 'image/webp' } });
    if (path.endsWith('03.webp')) return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    throw new TypeError('Failed to fetch');
  }) as unknown as typeof fetch;
  const progress: number[][] = [];
  const result = await downloadCatalogMedia(
    ['/rednote/a/01.webp', '/rednote/a/02.webp', '/rednote/a/03.webp', '/vocab/b/01.webp'],
    (done, total, failed) => progress.push([done, total, failed]),
    new AbortController().signal,
    { fetch: fetchImpl, openCache: async () => cache },
  );
  assert.deepEqual(fetched.sort(), ['/rednote/a/02.webp', '/rednote/a/03.webp', '/vocab/b/01.webp']);
  assert.deepEqual(result, { stored: 1, failed: 2 });
  assert.equal(stored.get('/rednote/a/02.webp'), 'frame');
  assert.equal(stored.has('/rednote/a/03.webp'), false, 'a page sent for a missing file is not kept');
  assert.deepEqual(progress.at(-1), [3, 3, 2]);
});

test('the pack warms speech in bounded batches, then fetches the catalog, and a stop ends it', async () => {
  const items = Array.from({ length: 320 }, (_, i) => sentence(`s${i}`, {}));
  const manifest = { version: 1, files: ['/vocab/a/01.webp'], bytes: 10, speech: ['Line.'] };
  const batches: number[] = [];
  const { cache, stored } = memoryCache();
  const deps: OfflinePackDeps = {
    fetch: (async (path: string) => path === '/catalog-offline.json'
      ? new Response(JSON.stringify(manifest))
      : new Response('pic', { headers: { 'content-type': 'image/webp' } })) as unknown as typeof fetch,
    openCache: async () => cache,
    warm: async entries => { batches.push(entries.length); },
  };
  const seen: OfflinePackProgress[] = [];
  const result = await runOfflinePack(items, progress => seen.push(progress), new AbortController().signal, deps);
  assert.deepEqual(batches, [150, 150, 21]);
  assert.equal(stored.get('/vocab/a/01.webp'), 'pic');
  assert.equal(result.clips, 321);
  assert.equal(result.files, 1);
  assert.equal(result.catalogUnavailable, false);
  assert.deepEqual(seen.filter(p => p.stage === 'speech').at(-1), { stage: 'speech', done: 321, total: 321, failed: 0 });

  const stop = new AbortController();
  batches.length = 0;
  deps.warm = async entries => { batches.push(entries.length); stop.abort(); };
  const stopped = await runOfflinePack(items, () => {}, stop.signal, deps);
  assert.deepEqual(batches, [150], 'no batch starts after the stop');
  assert.equal(stopped.files, 0, 'and the catalog stage never runs');
});

test('without a manifest the pack still does the speech, and says the catalog files were unavailable', async () => {
  const deps: OfflinePackDeps = {
    fetch: (async () => new Response('', { status: 404 })) as unknown as typeof fetch,
    openCache: async () => memoryCache().cache,
    warm: async () => {},
  };
  const result = await runOfflinePack([sentence('a', {})], () => {}, new AbortController().signal, deps);
  assert.equal(result.catalogUnavailable, true);
  assert.match(describeOfflinePackResult(result, { saved: 2, failed: 0 }), /^Ready for offline: 2 new pictures, 1 clips checked · RedNote files unavailable here$/);
});

test('the build’s manifest lists the catalog folders’ files with their size, and the TTS-read lines', () => {
  const out = mkdtempSync(join(tmpdir(), 'offline-manifest-'));
  mkdirSync(join(out, 'rednote/ep1'), { recursive: true });
  mkdirSync(join(out, 'vocab/body'), { recursive: true });
  mkdirSync(join(out, 'assets'), { recursive: true });
  writeFileSync(join(out, 'rednote/ep1/01.webp'), '12345');
  writeFileSync(join(out, 'vocab/body/01.webp'), '123');
  writeFileSync(join(out, 'rednote/ep1/.DS_Store'), 'x');
  writeFileSync(join(out, 'assets/index-a.js'), 'x');
  const manifest = buildCatalogOfflineManifest(out, {
    rednote: { collections: [{ sentences: [{ text: '{{Hi}} there.', audio: 'rednote-audio/ep1/01.mp3' }, { text: 'No [[recording]].' }] }] },
    vocab: { themes: [{ words: [{ word: 'eye gunk' }, { word: 'snot' }] }] },
  });
  assert.deepEqual(manifest.files, ['/rednote/ep1/01.webp', '/vocab/body/01.webp']);
  assert.equal(manifest.bytes, 8);
  // A line with its own recording isn't read by TTS; a themed word's lesson reads the word.
  assert.deepEqual(manifest.speech, ['No recording.', 'eye gunk', 'snot']);
});

test('the page and the worker name the one catalog cache', () => {
  assert.match(readRepoFile('public/sw.js'), /const CATALOG = 'catalog-media-v1';/);
  assert.match(readRepoFile('services/offlinePack.ts'), /export const CATALOG_CACHE = 'catalog-media-v1';/);
});
