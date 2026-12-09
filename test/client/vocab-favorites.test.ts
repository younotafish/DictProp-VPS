import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { isLiveWordOrPhrase } from '../../services/items.ts';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog.ts';
import {
  createVocabFavoriteItem,
  indexVocabFavorites,
  isVocabFavoriteItem,
  vocabFavoriteItemId,
  vocabFavoriteSource,
} from '../../services/vocabFavorites.ts';
import { createVocabProgressItem, indexVocabProgress } from '../../services/vocabProgress.ts';
import { isVocabItem, type StoredItem, type VocabCard, type WordAnalysis } from '../../types.ts';

const SAVED_AT = 1_700_000_000_000;

const analysis: WordAnalysis = {
  sense: 'noun: the fastening on a belt or strap',
  definition: 'A ring-shaped metal fastening at the end of a belt strap.',
  forms: ['buckles'],
  wordFamily: [{ word: 'buckle', pos: 'verb', chinese: '扣住' }],
  antonyms: [],
  confusables: ['clasp'],
  register: { level: '中性', explanation: 'The everyday word for the fastening.' },
  americanEnglish: { status: 'shared', explanation: 'The same word on both sides of the Atlantic.', evidence: ['Listed in American and British dictionaries alike.'] },
  synonyms: ['clasp'],
  examples: ['The buckle snapped shut.', 'He loosened the buckle a notch.'],
  pronunciation: { slowIpa: '/ˈbʌk.əl/', fastIpa: '/ˈbʌk.əl/', notes: 'The ck is a plain /k/.' },
  usageNotes: 'Both the noun and the verb are common.',
  history: 'From Old French bocle, the boss of a shield, through Latin buccula, a little cheek strap.',
  mnemonic: 'A buckle buckles under pressure — picture the belt loop bending shut.',
  imagePrompt: 'A close-up photograph of a brass belt buckle fastening a brown leather strap, plain background, bright light.',
};

const theme: VocabTheme = {
  id: 'clothing-parts',
  title: 'Clothing Parts',
  theme: '衣服部件',
  themeEn: 'Clothing Parts',
  sourceLabel: '草莓英语屋 · 小红书图文',
  sourceUrl: 'https://www.rednote.com/discovery/item/example',
  sourceKind: 'note',
  accent: 'amber',
  words: [],
};

const word: VocabWord = {
  id: 'clothing-parts:buckle',
  themeId: 'clothing-parts',
  themeTitle: 'Clothing Parts',
  word: 'buckle',
  ipa: '/ˈbʌk.əl/',
  chinese: '带扣',
  image: 'vocab/clothing-parts/buckle.webp',
  analysis,
  position: 12,
};

test('a vocab favorite is an ordinary notebook card carrying the word\'s analysis, picture and source', () => {
  const item = createVocabFavoriteItem(theme, word, SAVED_AT);
  assert.equal(item.type, 'vocab');
  assert.equal(isVocabItem(item), true);
  const data = item.data as VocabCard;
  assert.equal(data.id, `vocab-favorite:${word.id}`);
  assert.equal(data.id, vocabFavoriteItemId(word.id));
  assert.equal(data.vocabFavoriteOf, word.id);
  assert.equal(data.vocabFavoriteSource, '主题词汇 · 衣服部件');
  assert.equal(data.vocabFavoriteSource, vocabFavoriteSource(theme));
  assert.equal(data.sense, '主题词汇 · 衣服部件');
  assert.equal(data.word, 'buckle');
  assert.equal(data.chinese, '带扣');
  assert.equal(data.ipa, '/ˈbʌk.əl/');
  assert.equal(data.definition, analysis.definition);
  assert.deepEqual(data.examples, analysis.examples);
  assert.deepEqual(data.synonyms, analysis.synonyms);
  assert.equal(data.register, `中性 — ${analysis.register.explanation}`);
  assert.equal(data.mnemonic, analysis.mnemonic);
  assert.equal(data.history, analysis.history);
  assert.deepEqual(data.forms, analysis.forms);
  assert.deepEqual(data.wordFamily, analysis.wordFamily);
  assert.deepEqual(data.antonyms, analysis.antonyms);
  assert.deepEqual(data.confusables, analysis.confusables);
  assert.equal(data.imagePrompt, analysis.imagePrompt);
  assert.equal(data.imageUrl, '/vocab/clothing-parts/buckle.webp');
  assert.deepEqual(data.wordAnalysis, analysis);
  assert.equal(item.srs.id, data.id);
  assert.equal(item.srs.type, 'vocab');
  assert.equal(isVocabFavoriteItem(item), true);
});

test('a vocab favorite joins the notebook and its study queue by the notebook\'s own rules', () => {
  const item = createVocabFavoriteItem(theme, word, SAVED_AT);
  assert.equal(isLiveWordOrPhrase(item), true, 'a live word of the library: the Notebook lists it');
  assert.equal(!item.isDeleted && !item.isArchived && item.type !== 'sentence', true, 'the study queue takes it in');
  assert.equal(catalogProgressKind(item), null, 'not a catalog progress record');
});

test('a vocab favorite never reads as theme progress, and theme progress never reads as a favorite', () => {
  const favorite = createVocabFavoriteItem(theme, word, SAVED_AT);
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
  const favorite = createVocabFavoriteItem(theme, word, SAVED_AT);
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
