import assert from 'node:assert/strict';
import test from 'node:test';
import type { SentenceData } from '../../types.ts';
import { REDNOTE_COLLECTIONS, type RedNoteSentence } from '../../services/rednoteCatalog.ts';
import { createRedNoteProgressItem, withCurrentRedNoteAnalysis } from '../../services/rednoteProgress.ts';
import { createRedNoteFavoriteItem, redNoteFavoriteDraft } from '../../services/rednoteFavorites.ts';

// A RedNote record or favorite carries a copy of its line's analysis; when the catalog's analysis is rewritten (a new
// analysisRev), the copy is replaced and nothing else changes.

const line = REDNOTE_COLLECTIONS[0].sentences[0];
const rewritten: RedNoteSentence = { ...line, analysis: { ...line.analysis, translation: '新的翻译。' }, analysisRev: 'rev-new' };
const byId = new Map([[line.id, rewritten]]);

test('the catalog stamps every line with its analysis version', () => {
  assert.ok(REDNOTE_COLLECTIONS.every(c => c.sentences.every(s => typeof s.analysisRev === 'string' && s.analysisRev.length === 12)));
});

test('a record or favorite born with the current analysis needs nothing', () => {
  const current = new Map([[line.id, line]]);
  assert.equal(withCurrentRedNoteAnalysis(createRedNoteProgressItem(line, 1), current), null);
  assert.equal(withCurrentRedNoteAnalysis(createRedNoteFavoriteItem(redNoteFavoriteDraft(line), 1), current), null);
});

test('an older copy takes the rewritten analysis and version, keeping its schedule', () => {
  const record = createRedNoteProgressItem(line, 1);
  record.srs = { ...record.srs, totalReviews: 4 };
  const refreshed = withCurrentRedNoteAnalysis(record, byId);
  assert.ok(refreshed);
  assert.equal((refreshed.data as SentenceData).analysis?.translation, '新的翻译。');
  assert.equal((refreshed.data as SentenceData).catalogAnalysisRev, 'rev-new');
  assert.equal(refreshed.srs.totalReviews, 4);
  assert.equal(withCurrentRedNoteAnalysis(refreshed, byId), null, 'and then needs nothing more');
  const favorite = withCurrentRedNoteAnalysis(createRedNoteFavoriteItem(redNoteFavoriteDraft(line), 1), byId);
  assert.equal((favorite?.data as SentenceData).analysis?.translation, '新的翻译。');
});

test('deleted lines, deleted items and other sentences are left alone', () => {
  const record = createRedNoteProgressItem(line, 1);
  assert.equal(withCurrentRedNoteAnalysis({ ...record, isDeleted: true }, byId), null);
  assert.equal(withCurrentRedNoteAnalysis({ ...record, data: { ...record.data, catalogDeleted: true } }, byId), null);
  assert.equal(withCurrentRedNoteAnalysis({ ...record, data: { id: 'mine', text: 'x', sourceWord: 'x' } }, byId), null);
});
