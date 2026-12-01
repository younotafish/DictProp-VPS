import assert from 'node:assert/strict';
import test from 'node:test';
import { findStalledEnrichment } from '../src/enrichment-stall.js';
import {
  collectExpectedExampleSentenceHashes,
  readStoredExampleCoverage,
  type StoredSentenceEnrichmentRecord,
} from '../src/example-enrichment-coverage.js';
import { summarizeIncrementalEnrichmentBacklog, type AuditedItem } from '../src/incremental-enrichment.js';
import { advancedVocabContentHash } from '../src/local-enrichment-markers.js';
import { sentenceLookupHash } from '../src/sentence-lookup.js';
import { completeAnalysis, completeVocab } from './support/fixtures.js';

const HOUR = 60 * 60 * 1_000;
const now = Date.UTC(2026, 8, 28, 12);

const withAdvancedEnrichment = (data: Record<string, unknown>, generatedAt = 1) => ({
  ...data,
  advancedEnrichment: {
    version: 1,
    provider: 'claude-code',
    model: 'claude-opus-5-5',
    generatedAt,
    contentHash: advancedVocabContentHash(data),
  },
});

const enrichedExamples: StoredSentenceEnrichmentRecord[] = completeVocab.examples.map(example => ({
  lookup_hash: sentenceLookupHash(example),
  analysis: JSON.stringify(completeAnalysis),
  image_content_hash: 'image-hash',
  image_bytes: 1_000,
  updated_at: 1,
}));
// What the audit reads for these items: one pass over the stored rows, for every example they expect.
const storedFor = (items: AuditedItem[], records: StoredSentenceEnrichmentRecord[] = []) =>
  readStoredExampleCoverage(records, new Set(collectExpectedExampleSentenceHashes(items))).coverage;

test('the stall check stays quiet for a deferred image and for work the next cycle will reach', () => {
  const items = [
    // Its image was deferred three days ago and may never be drawn.
    { type: 'vocab', savedAt: now - 72 * HOUR, data: withAdvancedEnrichment({ ...completeVocab, id: 'deferred' }) },
    // Saved two hours ago: the next cycle will enrich it.
    { type: 'vocab', savedAt: now - 2 * HOUR, data: { id: 'fresh', word: 'fresh' } },
    // Saved yesterday but reviewed an hour ago, which restarts its clock.
    { type: 'vocab', savedAt: now - 30 * HOUR, updatedAt: now - HOUR, data: { id: 'reviewed', word: 'reviewed' } },
  ];

  const stall = findStalledEnrichment(items, storedFor(items, enrichedExamples), {
    overdueAfterHours: 18, imageGapTolerance: 20, now,
  });

  assert.equal(stall.textGaps, 0);
  // The deferred word owes both its stored image and its locally drawn one.
  assert.equal(stall.imageGaps, 2);
  assert.deepEqual(stall.alerts, []);
});

test('the stall check alerts when an analysis stays missing past the overdue window', () => {
  const items = [{
    type: 'vocab',
    savedAt: now - 20 * HOUR,
    data: { ...completeVocab, id: 'waiting', imageUrl: 'server:has_image' },
  }];

  const stall = findStalledEnrichment(items, storedFor(items, enrichedExamples), {
    overdueAfterHours: 18, imageGapTolerance: 20, examplesPublishedAt: now - 30 * HOUR, now,
  });

  assert.equal(stall.textGaps, 1);
  assert.equal(stall.imageGaps, 0);
  assert.equal(stall.lastLocalEnrichmentAt, now - 30 * HOUR);
  assert.deepEqual(stall.alerts, [
    '1 analysis has been due for over 18 h, so the local enrichment cycle may have stopped (it last published 30 h ago)',
  ]);
});

test('an analysis overdue while the cycle keeps publishing waits for the next cycle, until it has waited days', () => {
  const waiting = (hours: number) => [{
    type: 'vocab',
    savedAt: now - hours * HOUR,
    data: { ...completeVocab, id: 'waiting', imageUrl: 'server:has_image' },
  }];
  const check = (hours: number) => {
    const items = waiting(hours);
    return findStalledEnrichment(items, storedFor(items, enrichedExamples), {
      overdueAfterHours: 18, imageGapTolerance: 20, examplesPublishedAt: now - 2 * HOUR, now,
    });
  };

  // A vocabulary batch timed out last cycle; the cycle published two hours ago, so it isn't stopped.
  const late = check(20);
  assert.equal(late.textGaps, 1);
  assert.equal(late.stuckTextGaps, 0);
  assert.deepEqual(late.alerts, []);

  // Three days on, the cycle still hasn't finished it.
  const stuck = check(80);
  assert.equal(stuck.stuckTextGaps, 1);
  assert.deepEqual(stuck.alerts, [
    "1 analysis has been due for over 72 h although the local enrichment cycle keeps publishing (it last published " +
      "2 h ago), so it can't finish them",
  ]);
});

test('an example waits on its card\'s clock, and a saved sentence still rules it out', () => {
  const items = [
    {
      type: 'vocab',
      savedAt: now - 400 * HOUR,
      data: { id: 'old-card', examples: ['Keep {{going}} until the end of the road.', 'This is a {{test}} of patience.'] },
    },
    // Changed an hour ago, so its new example isn't due yet.
    { type: 'vocab', savedAt: now - 400 * HOUR, updatedAt: now - HOUR, data: { id: 'edited', examples: ['A brand new {{sentence}} here.'] } },
    // Saved an hour ago with its own analysis: the old card's first example no longer needs one.
    {
      type: 'sentence',
      savedAt: now - HOUR,
      data: {
        id: 'saved',
        text: 'Keep going until the end of the road.',
        analysis: completeAnalysis,
        analysisGeneratedAt: now - 3 * HOUR,
        imageUrl: 'server:has_image',
      },
    },
  ];

  const stall = findStalledEnrichment(items, storedFor(items), { overdueAfterHours: 18, imageGapTolerance: 20, now });

  assert.equal(stall.textGaps, 1);
  assert.equal(stall.imageGaps, 1);
  assert.equal(stall.lastLocalEnrichmentAt, now - 3 * HOUR);
});

test('the stall check alerts once overdue images outnumber the deferral allowance', () => {
  const items = ['a', 'b', 'c'].map(id => ({
    type: 'vocab',
    savedAt: now - 400 * HOUR,
    data: { id, word: id, imagePrompt: 'A photorealistic picture of the word on a sign.' },
  }));
  const check = (imageGapTolerance: number) =>
    findStalledEnrichment(items, storedFor(items), { overdueAfterHours: 18, imageGapTolerance, now }).alerts;

  assert.deepEqual(check(3), []);
  assert.deepEqual(check(2), [
    '3 images have been due for over 18 h, more than the 2 that deferred subjects explain, so the local enrichment ' +
      'cycle may have stopped (it has never published)',
  ]);
});

test('a phrase card missing only part of its content is counted in the backlog but raises no stall alert', () => {
  // Enriched, and its examples are analysed, but its image prompt is gone: incomplete content, nothing else owed.
  const { imagePrompt: _prompt, ...unprompted } = completeVocab;
  const items = [{
    type: 'phrase',
    savedAt: now - 30 * HOUR,
    data: { id: 'p-content', query: 'content only', vocabs: [withAdvancedEnrichment({ ...unprompted, id: 'card-content' })] },
  }];
  assert.equal(summarizeIncrementalEnrichmentBacklog(items, 0).gaps.recentNestedVocabContent, 1);
  const stall = findStalledEnrichment(items, storedFor(items, enrichedExamples), {
    overdueAfterHours: 18, imageGapTolerance: 20, now,
  });
  assert.equal(stall.textGaps, 0);
  assert.deepEqual(stall.alerts, []);
});
