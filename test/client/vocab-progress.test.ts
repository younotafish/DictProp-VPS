import assert from 'node:assert/strict';
import test from 'node:test';
import { indexCatalogProgress } from '../../services/catalogProgress.ts';
import {
  catalogProgressItemId,
  catalogProgressKind,
  isCatalogProgressItem,
} from '../../services/catalogProgressIdentity.ts';
import { SRSAlgorithm } from '../../services/srsAlgorithm.ts';
import type { VocabWord } from '../../services/vocabCatalog.ts';
import {
  buildVocabStudyItems,
  createVocabProgressItem,
  indexVocabProgress,
  withCurrentVocabAnalysis,
} from '../../services/vocabProgress.ts';
import type { SentenceData, StoredItem } from '../../types.ts';
import { EYE_GUNK_ANALYSIS as analysis } from '../support/word-analysis-fixture.ts';

const word = (id: string, text = 'eye gunk'): VocabWord => ({
  id: `body-fluids:${id}`,
  themeId: 'body-fluids',
  themeTitle: '认识身体分泌物英语词汇表达',
  themeName: '身体分泌物',
  word: text,
  ipa: analysis.pronunciation!.fastIpa,
  chinese: '眼屎',
  image: `vocab/body-fluids/${id}.webp`,
  analysis,
  analysisRev: 'rev-new',
  position: Number(id),
});

test('a vocab progress record is a RedNote record’s twin: the word as its text, its picture and its lesson analysis', () => {
  const item = createVocabProgressItem(word('01'), 123);
  assert.equal(item.data.id, 'vocab-word:body-fluids:01');
  assert.equal(catalogProgressItemId('vocab', 'body-fluids:01'), item.data.id);
  assert.equal(item.type, 'sentence');
  const data = item.data as SentenceData;
  assert.equal(data.text, 'eye gunk');
  assert.equal(data.catalogKind, 'vocab');
  assert.equal(data.catalogSentenceId, 'body-fluids:01');
  assert.equal(data.catalogCollectionId, 'body-fluids');
  assert.equal(data.imageUrl, '/vocab/body-fluids/01.webp');
  // The word opens in the sentence lesson, so its record carries the lesson's analysis and its version.
  assert.equal(data.analysis, analysis);
  assert.equal(data.catalogAnalysisRev, 'rev-new');
  assert.equal(data.wordAnalysis, undefined);
  assert.equal(data.sourceSense, '主题词汇 · 身体分泌物');
  assert.equal(item.savedAt, 123);
  assert.equal(item.srs.totalReviews, 0);
});

test('catalogProgressKind calls a vocab record vocab, and nothing else vocab', () => {
  const item = createVocabProgressItem(word('01'));
  assert.equal(catalogProgressKind(item), 'vocab');
  assert.equal(isCatalogProgressItem(item), true);

  const data = item.data as SentenceData;
  const cases: [string, StoredItem][] = [
    ['no catalogKind', { ...item, data: { ...data, catalogKind: undefined } }],
    ['another catalog’s kind', { ...item, data: { ...data, catalogKind: 'rednote' } }],
    ['an id that names another word', { ...item, data: { ...data, catalogSentenceId: 'body-fluids:02' } }],
    ['no collection', { ...item, data: { ...data, catalogCollectionId: '' } }],
    ['a word card wearing the id', { ...item, type: 'vocab' }],
  ];
  for (const [name, broken] of cases) assert.equal(catalogProgressKind(broken), null, name);
});

test('the vocab index holds only live vocab records, and the other catalogs’ indexes hold none of them', () => {
  const live = createVocabProgressItem(word('01'), 1);
  const deleted = { ...createVocabProgressItem(word('02'), 1), isDeleted: true };
  const rednote = ((): StoredItem => ({
    type: 'sentence',
    data: {
      id: 'rednote-sentence:betty-ep01:01', text: 'A line.', sourceWord: 'line',
      catalogKind: 'rednote', catalogSentenceId: 'betty-ep01:01', catalogCollectionId: 'betty-ep01',
    },
    savedAt: 1,
    srs: SRSAlgorithm.createNew('rednote-sentence:betty-ep01:01', 'sentence'),
  }))();
  const saved: StoredItem = {
    type: 'sentence',
    data: { id: 'sentence-1', text: 'eye gunk is gross.', sourceWord: 'gross' },
    savedAt: 1,
    srs: SRSAlgorithm.createNew('sentence-1', 'sentence'),
  };
  const items = [live, deleted, rednote, saved];

  assert.deepEqual([...indexVocabProgress(items).keys()], ['body-fluids:01']);
  assert.deepEqual([...indexCatalogProgress(items, 'rednote').keys()], ['betty-ep01:01']);
  assert.deepEqual([...indexCatalogProgress(items, 'real-life').keys()], []);
  assert.deepEqual([...indexCatalogProgress(items, 'essay').keys()], []);
});

test('a study run opens the stored record where there is one and a fresh one where there is not', () => {
  const stored = createVocabProgressItem(word('01'), 1);
  const index = indexVocabProgress([stored]);
  const run = buildVocabStudyItems([word('01'), word('02', 'earwax')], index, 999);
  assert.equal(run[0], stored);
  assert.equal(run[1].data.id, 'vocab-word:body-fluids:02');
  assert.equal(run[1].savedAt, 999);
  // The same word id under another catalog is a different record entirely.
  assert.notEqual(run[1].data.id, catalogProgressItemId('rednote', 'body-fluids:02'));
});

test('a record with an older analysis, or the old word-card analysis, takes the word’s current one and keeps its schedule', () => {
  const byId = new Map([[word('01').id, word('01')]]);
  const current = createVocabProgressItem(word('01'), 1);
  assert.equal(withCurrentVocabAnalysis(current, byId), null, 'already current');

  const reviewed = { ...current, srs: { ...current.srs, totalReviews: 3 } };
  const old = {
    ...reviewed,
    data: { ...(reviewed.data as SentenceData), analysis: undefined, catalogAnalysisRev: undefined, sourceSense: 'old title', wordAnalysis: { sense: 'x' } },
  } as unknown as StoredItem;
  const refreshed = withCurrentVocabAnalysis(old, byId);
  assert.ok(refreshed);
  const data = refreshed.data as SentenceData;
  assert.equal(data.analysis, analysis);
  assert.equal(data.catalogAnalysisRev, 'rev-new');
  assert.equal(data.sourceSense, '主题词汇 · 身体分泌物');
  assert.equal('wordAnalysis' in data, false);
  assert.equal(refreshed.srs.totalReviews, 3);

  assert.equal(withCurrentVocabAnalysis({ ...old, isDeleted: true }, byId), null, 'deleted');
  assert.equal(withCurrentVocabAnalysis({ ...old, data: { ...(old.data as SentenceData), catalogDeleted: true } }, byId), null, 'word deleted');
  assert.equal(withCurrentVocabAnalysis(old, new Map()), null, 'word gone from the catalog');
});

test('a record whose picture is no longer the word’s takes the current picture and keeps everything else', () => {
  const byId = new Map([[word('01').id, word('01')]]);
  const current = createVocabProgressItem(word('01'), 1);
  const stale = { ...current, data: { ...(current.data as SentenceData), imageUrl: '/vocab/body-fluids/01.old-crop.webp' } };
  const refreshed = withCurrentVocabAnalysis(stale, byId);
  assert.ok(refreshed);
  assert.equal((refreshed.data as SentenceData).imageUrl, `/${word('01').image}`);
  assert.equal((refreshed.data as SentenceData).catalogAnalysisRev, 'rev-new');
  assert.equal(withCurrentVocabAnalysis(refreshed, byId), null, 'current once refreshed');
});
