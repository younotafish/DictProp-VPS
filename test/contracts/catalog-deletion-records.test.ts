import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoredItem } from '../../types.ts';
import { EYE_GUNK_ANALYSIS } from '../support/word-analysis-fixture.ts';
import { REDNOTE_COLLECTIONS, type RedNoteCollection, type RedNoteSentence } from '../../services/rednoteCatalog.ts';
import type { VocabTheme } from '../../services/vocabCatalog.ts';
import { planRedNoteCollectionDeletion, planRedNoteSentenceDeletion } from '../../services/rednoteDeletions.ts';
import { planVocabThemeDeletion, planVocabWordDeletion } from '../../services/vocabDeletions.ts';
import { repairCatalogRecord } from '../../services/catalogDeletions.ts';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { createRedNoteProgressItem } from '../../services/rednoteProgress.ts';
import { syntheticSourceItem } from '../../services/sentenceSource.ts';
import { validateStoredItem } from '../../server/src/validation.js';

// Every record a catalog deletion writes must be one the server takes: a refused record stays on the device
// that wrote it, so the deletion never reaches the learner's other devices. RedNote's first episode
// tombstones had empty text and were refused; repairCatalogRecord puts those, and the lesson Delete's
// word-card-shaped records, right.

const episode: RedNoteCollection = REDNOTE_COLLECTIONS[0];
const line: RedNoteSentence = episode.sentences[0];
const theme = {
  id: 'body', title: 'Body', words: [{
    id: 'body:01', themeId: 'body', themeTitle: 'Body', themeName: '身体', word: 'eye gunk',
    ipa: EYE_GUNK_ANALYSIS.pronunciation!.fastIpa, chinese: '眼屎', image: 'vocab/body/01.webp',
    analysis: EYE_GUNK_ANALYSIS, analysisRev: 'rev-1', position: 1,
  }],
} as unknown as VocabTheme;

const accepted = (item: StoredItem) => {
  const problem = validateStoredItem(JSON.parse(JSON.stringify(item)));
  assert.equal(problem, null, `${item.data.id}: ${problem}`);
};

test('every deletion record a plan writes passes the server’s validation', () => {
  for (const plan of [
    planRedNoteSentenceDeletion([], line),
    planRedNoteCollectionDeletion([], episode),
    planVocabWordDeletion([], theme.words[0]),
    planVocabThemeDeletion([], theme),
  ]) plan.upserts.forEach(accepted);
});

test('an empty-text tombstone from the first build is repaired into one the server takes', () => {
  const tombstone = planRedNoteCollectionDeletion([], episode).upserts[0];
  const old = { ...tombstone, data: { ...tombstone.data, text: '', sourceWord: '' } } as StoredItem;
  assert.notEqual(validateStoredItem(JSON.parse(JSON.stringify(old))), null, 'the old shape is refused');
  const repaired = repairCatalogRecord(old);
  assert.ok(repaired);
  accepted(repaired);
  assert.equal(repairCatalogRecord(repaired), null, 'a repaired record needs nothing more');
});

test('a lesson Delete written in its word card’s shape is repaired into the deleted line’s sentence record', () => {
  const record = createRedNoteProgressItem(line, 1);
  const card = syntheticSourceItem(record.data.id, 'Hi', undefined, line.text);
  const broken = { ...card, data: { ...record.data, catalogDeleted: true } } as StoredItem;
  assert.notEqual(validateStoredItem(JSON.parse(JSON.stringify(broken))), null, 'the broken shape is refused');
  const repaired = repairCatalogRecord(broken);
  assert.ok(repaired);
  assert.equal(repaired.type, 'sentence');
  assert.equal(catalogProgressKind(repaired), 'rednote');
  accepted(repaired);
});

test('healthy records need no repair', () => {
  assert.equal(repairCatalogRecord(createRedNoteProgressItem(line, 1)), null);
  planRedNoteSentenceDeletion([], line).upserts.forEach(item => assert.equal(repairCatalogRecord(item), null));
});
