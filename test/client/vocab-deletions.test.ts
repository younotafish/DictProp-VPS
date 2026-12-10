import assert from 'node:assert/strict';
import test from 'node:test';
import type { SentenceData, StoredItem, WordAnalysis } from '../../types.ts';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog.ts';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { isOwnSentence } from '../../services/learningLoop/standing.ts';
import { createVocabProgressItem, indexVocabProgress } from '../../services/vocabProgress.ts';
import { summarizeCatalogProgress } from '../../services/catalogProgress.ts';
import { indexVocabDeletions, planVocabThemeDeletion, planVocabWordDeletion, visibleVocabThemes } from '../../services/vocabDeletions.ts';
import { indexRedNoteDeletions } from '../../services/rednoteDeletions.ts';
import { filterVocabWords } from '../../views/reading/vocabFilter.ts';

// The themed Vocabulary's deletions (services/vocabDeletions): catalogDeletions' rules for kind 'vocab'.

const analysis = { examples: ['One.', 'Two.'], register: { level: '中性' }, pronunciation: { fastIpa: '/x/' } } as unknown as WordAnalysis;

const word = (themeId: string, n: number, text: string, chinese: string): VocabWord => ({
  id: `${themeId}:${String(n).padStart(2, '0')}`,
  themeId,
  themeTitle: themeId,
  word: text,
  ipa: '/x/',
  chinese,
  image: `vocab/${themeId}/${n}.webp`,
  analysis,
  position: n,
});

const theme = (id: string, words: [string, string][]): VocabTheme => ({
  id,
  title: id,
  theme: id,
  themeEn: id,
  sourceLabel: '',
  sourceUrl: 'https://www.rednote.com/x',
  sourceKind: 'note',
  accent: 'amber',
  words: words.map(([text, chinese], i) => word(id, i + 1, text, chinese)),
});

const body = theme('body', [['sweat', '汗'], ['tears', '眼泪'], ['saliva', '唾液']]);
const clothes = theme('clothes', [['collar', '领子']]);

test('a word deletion flags a fresh record and keeps its favorites', () => {
  const plan = planVocabWordDeletion([], body.words[1]);
  assert.equal(plan.upserts.length, 1);
  const record = plan.upserts[0];
  assert.equal(record.data.id, 'vocab-word:body:02');
  assert.equal((record.data as SentenceData).catalogDeleted, true);
  assert.equal(catalogProgressKind(record), 'vocab');
  assert.deepEqual(plan.deleteIds, []);
  const deletions = indexVocabDeletions(plan.upserts);
  assert.deepEqual([...deletions.lines], ['body:02']);
  assert.deepEqual(visibleVocabThemes([body, clothes], deletions).map(t => t.words.map(w => w.word)), [['sweat', 'saliva'], ['collar']]);
});

test('a word deletion keeps the learner’s schedule on their own record', () => {
  const own = { ...createVocabProgressItem(body.words[0], 1), srs: { ...createVocabProgressItem(body.words[0], 1).srs, totalReviews: 4 } };
  const plan = planVocabWordDeletion([own], body.words[0], 99);
  assert.equal(plan.upserts[0].srs.totalReviews, 4);
  assert.equal(plan.upserts[0].updatedAt, 99);
});

test('a theme deletion is a vocab tombstone that hides the theme and never counts as a word or a sentence', () => {
  const plan = planVocabThemeDeletion([], body);
  const tombstone = plan.upserts[0];
  assert.equal(tombstone.data.id, 'vocab-word:body');
  assert.equal(catalogProgressKind(tombstone), 'vocab');
  assert.equal(isOwnSentence(tombstone), false);
  assert.deepEqual(plan.deleteIds, []);
  const items: StoredItem[] = [tombstone];
  assert.deepEqual(visibleVocabThemes([body, clothes], indexVocabDeletions(items)).map(t => t.id), ['clothes']);
  // The tombstone is keyed by the theme, which no word id equals, so no word's standing reads it.
  assert.equal(summarizeCatalogProgress(body.words, indexVocabProgress(items), 0).reviewed, 0);
  // And one catalog's deletions never hide another's.
  assert.equal(indexRedNoteDeletions(items).collections.size, 0);
});

test('a deleted (undone) tombstone hides nothing', () => {
  const tombstone = { ...planVocabThemeDeletion([], body).upserts[0], isDeleted: true };
  assert.equal(visibleVocabThemes([body], indexVocabDeletions([tombstone]))[0], body);
});

test('a theme’s list filters by word or Chinese, ignoring case', () => {
  const index = indexVocabProgress([]);
  const all = { reviewFilter: 'all' as const, query: '' };
  assert.deepEqual(filterVocabWords(body.words, { ...all, query: 'SWE' }, index, 0).map(w => w.word), ['sweat']);
  assert.deepEqual(filterVocabWords(body.words, { ...all, query: '眼泪' }, index, 0).map(w => w.word), ['tears']);
  assert.equal(filterVocabWords(body.words, { reviewFilter: 'memorized', query: '' }, index, 0).length, 0);
});

test('deleting a theme again after an undo revives its tombstone, keeping the server revision', () => {
  const first = planVocabThemeDeletion([], body, 100).upserts[0];
  const undone: StoredItem = { ...first, isDeleted: true, updatedAt: 150, serverRevision: 42 };
  const again = planVocabThemeDeletion([undone], body, 200).upserts[0];
  assert.equal(again.isDeleted, false);
  assert.equal(again.serverRevision, 42);
  assert.equal(again.updatedAt, 200);
  assert.deepEqual([...indexVocabDeletions([again]).collections], ['body']);
});
