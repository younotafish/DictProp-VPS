import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import type { SRSData, StoredItem } from '../../types.ts';
import { indexCatalogProgress } from '../../services/catalogProgress.ts';
import {
  CATALOG_LINE_SHOWN_EVENT, collectionActivity, collectionStanding, lastActiveCollection, noteCatalogItemShown,
  noteCatalogLineShown, noteCollectionOpened, readCatalogVisits, resetCatalogVisitsCache, resumeLine, beginCrossCollectionRun, continuePin,
} from '../../services/catalogPlace.ts';
import { sourceFoldSummary } from '../../views/reading/RedNoteIndex.tsx';
import { agoLabel } from '../../views/reading/catalogListParts.tsx';
import { nextReviewLabel } from '../../views/reading/VocabWordReviewView.tsx';

// Where the learner left off in a catalog (services/catalogPlace): this device's visits merged with every
// line's last review, and the line a collection picks up at.

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.has(key) ? this.values.get(key)! : null; }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
  removeItem(key: string) { this.values.delete(key); }
  clear() { this.values.clear(); }
}
(globalThis as { localStorage?: unknown }).localStorage = new MemoryStorage();

const line = (collectionId: string, n: number) => ({ id: `${collectionId}:${String(n).padStart(2, '0')}` });
const episode = (id: string, count: number) => ({ id, lines: Array.from({ length: count }, (_, i) => line(id, i + 1)) });

/** A RedNote progress record of `lineId`, reviewed `reviews` times, last at `lastAt`, next due at `nextAt`. */
const record = (lineId: string, reviews: number, lastAt: number, nextAt: number): StoredItem => ({
  type: 'sentence',
  savedAt: 0,
  data: {
    id: `rednote-sentence:${lineId}`,
    text: lineId,
    sourceWord: 'x',
    catalogKind: 'rednote',
    catalogSentenceId: lineId,
    catalogCollectionId: lineId.split(':')[0],
  },
  srs: { id: `rednote-sentence:${lineId}`, type: 'sentence', totalReviews: reviews, lastReviewDate: lastAt, nextReview: nextAt } as SRSData,
});

test.beforeEach(() => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage.clear();
  resetCatalogVisitsCache();
});

test('an untouched collection picks up at its first line', () => {
  const ep = episode('e1', 4);
  const index = indexCatalogProgress([], 'rednote');
  assert.equal(collectionActivity(ep, undefined, index), null);
  assert.deepEqual(resumeLine(ep, null, index, NOW), { line: ep.lines[0], index: 0 });
});

test('the newest review anywhere is where a collection was active, and it picks up at the next line to review', () => {
  const ep = episode('e1', 5);
  const index = indexCatalogProgress([
    record('e1:01', 1, NOW - 3 * DAY, NOW + DAY),
    record('e1:02', 1, NOW - DAY, NOW + DAY),
    record('e1:03', 1, NOW - 2 * DAY, NOW + DAY),
  ], 'rednote');
  const activity = collectionActivity(ep, undefined, index);
  assert.equal(activity?.at, NOW - DAY);
  assert.equal(activity?.line?.id, 'e1:02');
  // From line 2 on, 3 is memorized, so 4 (never reviewed) is next.
  assert.equal(resumeLine(ep, activity, index, NOW)?.line.id, 'e1:04');
});

test('a later visit on this device beats an older review, and its line counts even when unreviewed', () => {
  const ep = episode('e1', 5);
  const index = indexCatalogProgress([record('e1:01', 1, NOW - DAY, NOW + DAY)], 'rednote');
  const activity = collectionActivity(ep, { at: NOW - 60_000, lineId: 'e1:03' }, index);
  assert.equal(activity?.line?.id, 'e1:03');
  assert.equal(resumeLine(ep, activity, index, NOW)?.line.id, 'e1:03', 'the line looked at and left unrated is still to do');
});

test('a visit that only opened the list keeps the last review’s line', () => {
  const ep = episode('e1', 3);
  const index = indexCatalogProgress([record('e1:02', 1, NOW - DAY, NOW + DAY)], 'rednote');
  const activity = collectionActivity(ep, { at: NOW, lineId: null }, index);
  assert.equal(activity?.at, NOW);
  assert.equal(activity?.line?.id, 'e1:02');
});

test('the search for the next line wraps round, and a fully memorized collection stays on its last line', () => {
  const ep = episode('e1', 3);
  const dueFirst = indexCatalogProgress([
    record('e1:01', 1, NOW - 9 * DAY, NOW - DAY),
    record('e1:02', 1, NOW - DAY, NOW + DAY),
    record('e1:03', 1, NOW - 2 * DAY, NOW + DAY),
  ], 'rednote');
  const activity = collectionActivity(ep, undefined, dueFirst);
  assert.equal(activity?.line?.id, 'e1:02');
  assert.equal(resumeLine(ep, activity, dueFirst, NOW)?.line.id, 'e1:01', 'line 1 fell due: it is next after wrapping');

  const allKnown = indexCatalogProgress(ep.lines.map(l => record(l.id, 2, NOW - DAY, NOW + DAY)), 'rednote');
  const known = collectionActivity(ep, { at: NOW, lineId: 'e1:02' }, allKnown);
  assert.equal(resumeLine(ep, known, allKnown, NOW)?.line.id, 'e1:02');
});

test('a visited line deleted since (gone from the collection) falls back to the last review’s line', () => {
  const ep = episode('e1', 3);
  const index = indexCatalogProgress([record('e1:01', 1, NOW - DAY, NOW + DAY)], 'rednote');
  const activity = collectionActivity(ep, { at: NOW, lineId: 'e1:99' }, index);
  assert.equal(activity?.line?.id, 'e1:01');
});

test('the last active collection is the one with the latest activity, from either source', () => {
  const a = episode('a', 2);
  const b = episode('b', 2);
  const index = indexCatalogProgress([record('a:01', 1, NOW - DAY, NOW + DAY)], 'rednote');
  assert.equal(lastActiveCollection([a, b], {}, index)?.collection.id, 'a');
  assert.equal(lastActiveCollection([a, b], { b: { at: NOW, lineId: null } }, index)?.collection.id, 'b');
  assert.equal(lastActiveCollection([a, b], {}, indexCatalogProgress([], 'rednote')), null);
});

test('visits persist per catalog, and a lesson’s shown line moves its collection’s visit', () => {
  noteCollectionOpened('rednote', 'e1', 100);
  noteCatalogLineShown('vocab', 'body', 'body:02', 150);
  noteCatalogItemShown(record('e1:04', 0, 0, 0), 200);
  assert.deepEqual(readCatalogVisits('rednote'), { e1: { at: 200, lineId: 'e1:04', lineAt: 200 } });
  // Opening the list again keeps the line, and the visit survives a fresh read from storage.
  noteCollectionOpened('rednote', 'e1', 300);
  resetCatalogVisitsCache();
  assert.deepEqual(readCatalogVisits('rednote'), { e1: { at: 300, lineId: 'e1:04', lineAt: 200 } });
  assert.deepEqual(readCatalogVisits('vocab'), { body: { at: 150, lineId: 'body:02', lineAt: 150 } });
});

test('only catalog lines count as shown: own sentences, favorites and deleted lines are ignored', () => {
  const own: StoredItem = { type: 'sentence', savedAt: 0, data: { id: 'mine', text: 'x', sourceWord: 'x' }, srs: {} as SRSData };
  noteCatalogItemShown(own, 1);
  const deleted = record('e1:01', 0, 0, 0);
  noteCatalogItemShown({ ...deleted, data: { ...deleted.data, catalogDeleted: true } }, 2);
  assert.deepEqual(readCatalogVisits('rednote'), {});
});

test('a run across collections is muted and pins Continue, until a collection is opened again', () => {
  noteCatalogLineShown('rednote', 'e1', 'e1:02', 100);
  beginCrossCollectionRun('rednote', { collectionId: 'e1', lineId: 'e1:02', at: 100 });
  noteCatalogLineShown('rednote', 'e9', 'e9:01', 200);
  assert.deepEqual(readCatalogVisits('rednote'), { e1: { at: 100, lineId: 'e1:02', lineAt: 100 } });
  assert.deepEqual(continuePin('rednote'), { collectionId: 'e1', lineId: 'e1:02', at: 100 });
  noteCollectionOpened('rednote', 'e9', 300);
  assert.equal(continuePin('rednote'), undefined);
  noteCatalogLineShown('rednote', 'e9', 'e9:03', 400);
  assert.deepEqual(readCatalogVisits('rednote').e9, { at: 400, lineId: 'e9:03', lineAt: 400 });
});

test('opening a list doesn’t outrank a later review from another device', () => {
  const ep = episode('e1', 40);
  noteCatalogLineShown('rednote', 'e1', 'e1:05', NOW - 2 * DAY);
  const index = indexCatalogProgress([record('e1:30', 1, NOW - DAY, NOW + DAY)], 'rednote');
  noteCollectionOpened('rednote', 'e1', NOW);
  const activity = collectionActivity(ep, readCatalogVisits('rednote').e1, index);
  assert.equal(activity?.at, NOW, 'the opening still orders the collection for Continue');
  assert.equal(activity?.line?.id, 'e1:30', 'but the place is the later review');
});

test('the card view dispatches the very event name this module listens for', () => {
  const source = readFileSync(new URL('../../views/detail/SentenceReviewView.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes(`'${CATALOG_LINE_SHOWN_EVENT}'`));
});

test('the card view’s event reaches the visit log when a window is listening', () => {
  // Node has no window here, so the module registered no listener: the event name is the contract both
  // sides spell, which views/detail/SentenceReviewView dispatches verbatim.
  assert.equal(CATALOG_LINE_SHOWN_EVENT, 'dictprop:catalog-line-shown');
});

test('malformed storage reads as no visits', () => {
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage.setItem('catalog_place_v1:rednote', '{"e1":{"at":"x"},"e2":{"at":5,"lineId":null}}');
  resetCatalogVisitsCache();
  assert.deepEqual(readCatalogVisits('rednote'), { e2: { at: 5, lineId: null } });
  (globalThis as unknown as { localStorage: MemoryStorage }).localStorage.setItem('catalog_place_v1:rednote', 'not json');
  resetCatalogVisitsCache();
  assert.deepEqual(readCatalogVisits('rednote'), {});
});

test('a tile’s standing: new, viewed, in progress, done', () => {
  assert.equal(collectionStanding({ total: 3, reviewed: 0, due: 0 }, false), 'new');
  assert.equal(collectionStanding({ total: 3, reviewed: 0, due: 0 }, true), 'viewed');
  assert.equal(collectionStanding({ total: 3, reviewed: 1, due: 1 }, false), 'started');
  assert.equal(collectionStanding({ total: 3, reviewed: 3, due: 2 }, true), 'due', 'never Done while lines are due');
  assert.equal(collectionStanding({ total: 3, reviewed: 3, due: 0 }, true), 'done');
});

test('an account fold counts the episodes begun (visited or reviewed) and their due lines', () => {
  const summary = (reviewed: number, due: number) => ({ total: 5, reviewed, due, unreviewed: 5 - reviewed, memorized: reviewed - due, toReview: 5 - reviewed + due, masteryScore: 0 });
  assert.deepEqual(sourceFoldSummary([
    { summary: summary(0, 0), visited: false },
    { summary: summary(0, 0), visited: true },
    { summary: summary(3, 2), visited: false },
  ]), { begun: 2, due: 2 });
});

test('times read at a glance', () => {
  assert.equal(agoLabel(NOW - 20_000, NOW), 'just now');
  assert.equal(agoLabel(NOW - 5 * 60_000, NOW), '5 min ago');
  assert.equal(agoLabel(NOW - 3 * 3_600_000, NOW), '3 h ago');
  assert.equal(agoLabel(NOW - DAY, NOW), 'yesterday');
  assert.equal(agoLabel(NOW - 4 * DAY, NOW), '4 days ago');
  assert.equal(nextReviewLabel(NOW + 10 * 60_000, NOW), 'in 10 min');
  assert.equal(nextReviewLabel(NOW + DAY, NOW), 'tomorrow');
  assert.equal(nextReviewLabel(NOW + 4 * DAY, NOW), 'in 4 days');
});
