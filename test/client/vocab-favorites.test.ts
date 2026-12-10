import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { isLiveWordOrPhrase } from '../../services/items.ts';
import type { VocabWord } from '../../services/vocabCatalog.ts';
import {
  createVocabFavoriteItem,
  indexVocabFavorites,
  isVocabFavoriteItem,
  vocabFavoriteDraft,
  vocabFavoriteDraftFromRecord,
  vocabFavoriteItemId,
  vocabWordSource,
} from '../../services/vocabFavorites.ts';
import { createVocabProgressItem, indexVocabProgress } from '../../services/vocabProgress.ts';
import { isVocabItem, type SentenceData, type StoredItem, type VocabCard } from '../../types.ts';
import { EYE_GUNK_ANALYSIS as analysis } from '../support/word-analysis-fixture.ts';

const SAVED_AT = 1_700_000_000_000;
const term = analysis.terms[0];

const word: VocabWord = {
  id: 'body-secretions:01',
  themeId: 'body-secretions',
  themeTitle: '认识身体分泌物英语词汇表达',
  themeName: '身体分泌物',
  word: 'eye gunk',
  ipa: analysis.pronunciation!.fastIpa,
  chinese: '眼屎',
  image: 'vocab/body-secretions/01.webp',
  analysis,
  analysisRev: 'rev-1',
  position: 1,
};

test('a vocab favorite is an ordinary notebook card carrying the word card fields of the word\'s own term, its picture and source', () => {
  const item = createVocabFavoriteItem(vocabFavoriteDraft(word), SAVED_AT);
  assert.equal(item.type, 'vocab');
  assert.equal(isVocabItem(item), true);
  const data = item.data as VocabCard;
  assert.equal(data.id, `vocab-favorite:${word.id}`);
  assert.equal(data.id, vocabFavoriteItemId(word.id));
  assert.equal(data.vocabFavoriteOf, word.id);
  assert.equal(data.vocabFavoriteSource, '主题词汇 · 身体分泌物');
  assert.equal(data.vocabFavoriteSource, vocabWordSource(word.themeName));
  assert.equal(data.sense, '主题词汇 · 身体分泌物');
  assert.equal(data.word, 'eye gunk');
  assert.equal(data.chinese, term.chinese, 'the analysis gloss of the word, as the lesson saves it');
  assert.equal(data.ipa, word.ipa);
  assert.equal(data.definition, term.originalMeaning);
  assert.deepEqual(data.examples, term.examples);
  assert.deepEqual(data.synonyms, term.synonyms);
  assert.deepEqual(data.antonyms, term.antonyms);
  assert.equal(data.history, term.historicalEvolution);
  assert.equal(data.imagePrompt, analysis.imagePrompt);
  assert.equal(data.imageUrl, '/vocab/body-secretions/01.webp');
  assert.equal(data.wordAnalysis, undefined);
  assert.equal(item.srs.id, data.id);
  assert.equal(item.srs.type, 'vocab');
  assert.equal(isVocabFavoriteItem(item), true);
});

test('a vocab favorite joins the notebook and its study queue by the notebook\'s own rules', () => {
  const item = createVocabFavoriteItem(vocabFavoriteDraft(word), SAVED_AT);
  assert.equal(isLiveWordOrPhrase(item), true, 'a live word of the library: the Notebook lists it');
  assert.equal(!item.isDeleted && !item.isArchived && item.type !== 'sentence', true, 'the study queue takes it in');
  assert.equal(catalogProgressKind(item), null, 'not a catalog progress record');
});

test('a vocab favorite never reads as theme progress, and theme progress never reads as a favorite', () => {
  const favorite = createVocabFavoriteItem(vocabFavoriteDraft(word), SAVED_AT);
  const record = createVocabProgressItem(word);
  assert.equal(record.type, 'sentence');
  assert.equal(isVocabFavoriteItem(record), false);
  assert.notEqual(favorite.data.id, record.data.id);
  // Deleting the favorite (the unfavorite path) touches only the favorite's own id.
  assert.equal(indexVocabProgress([favorite, record]).size, 1);
  assert.equal(indexVocabFavorites([favorite, record]).size, 1);
  assert.equal(indexVocabFavorites([{ ...favorite, isDeleted: true }]).size, 0);
});

test('the favorites index holds live favorites by catalog word id, and nothing else', () => {
  const favorite = createVocabFavoriteItem(vocabFavoriteDraft(word), SAVED_AT);
  const deleted: StoredItem = { ...favorite, isDeleted: true };
  const ownCard: StoredItem = {
    ...favorite,
    data: { ...(favorite.data as VocabCard), id: 'own-card', vocabFavoriteOf: undefined, vocabFavoriteSource: undefined },
  };
  const index = indexVocabFavorites([favorite, deleted, ownCard]);
  assert.deepEqual([...index.keys()], [word.id]);
  assert.equal(index.get(word.id), favorite);
});

test('a vocab favorite\'s id collides with no sentence favorite or progress id', () => {
  const id = vocabFavoriteItemId(word.id);
  assert.ok(!id.startsWith('rednote-favorite:'), 'not a red note sentence favorite');
  assert.ok(!id.startsWith('catalog-favorite:'), 'not a catalog sentence favorite');
  assert.ok(!id.startsWith('vocab-word:'), 'not a theme progress record');
});

test('the lesson favorites a word from its progress record: the same card the theme list saves', () => {
  const record = createVocabProgressItem(word, SAVED_AT);
  const draft = vocabFavoriteDraftFromRecord(record.data as SentenceData);
  assert.ok(draft);
  const fromLesson = createVocabFavoriteItem(draft, SAVED_AT).data as VocabCard;
  const fromList = createVocabFavoriteItem(vocabFavoriteDraft(word), SAVED_AT).data as VocabCard;
  assert.equal(fromLesson.id, fromList.id);
  assert.equal(fromLesson.vocabFavoriteSource, fromList.vocabFavoriteSource);
  assert.equal(fromLesson.definition, fromList.definition);
  assert.equal(fromLesson.ipa, fromList.ipa);
  assert.equal(fromLesson.imageUrl, fromList.imageUrl);
  // A sentence record of another catalog makes no word favorite.
  assert.equal(vocabFavoriteDraftFromRecord({ ...(record.data as SentenceData), catalogKind: 'rednote' }), null);
});
