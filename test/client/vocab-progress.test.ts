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
} from '../../services/vocabProgress.ts';
import type { SentenceData, StoredItem, WordAnalysis } from '../../types.ts';

const analysis: WordAnalysis = {
  sense: 'noun: the sticky stuff in the corners of the eyes',
  definition: 'The yellowish substance that collects in the corners of the eyes during sleep.',
  forms: [],
  wordFamily: [{ word: 'gunky', pos: 'adj', chinese: '黏糊糊的' }],
  antonyms: [],
  confusables: ['crud', 'goop'],
  register: { level: '日常口语', explanation: 'The everyday word; doctors say rheum.' },
  americanEnglish: { status: 'american', explanation: 'The usual American word.', evidence: ['Listed as informal American.'] },
  synonyms: ['sleep'],
  examples: ['I woke up with eye gunk.', 'Wipe the eye gunk away.'],
  pronunciation: { slowIpa: '/ˈaɪ ˈɡʌŋk/', fastIpa: '/aɪ ˈɡʌŋk/', notes: 'Runs together.' },
  usageNotes: 'Informal.',
  history: 'Gunk is American slang from the 1920s, probably from a trade name for a cleaning compound.',
  mnemonic: 'Gunk is any sticky mess — this is the eye kind.',
  imagePrompt: 'A close-up cartoon of a sleepy eye with a small crusty yellow blob in its inner corner, soft morning light.',
};

const word = (id: string, text = 'eye gunk'): VocabWord => ({
  id: `body-fluids:${id}`,
  themeId: 'body-fluids',
  themeTitle: '认识身体分泌物英语词汇表达',
  word: text,
  ipa: '/aɪ ˈɡʌŋk/',
  chinese: '眼屎',
  image: `vocab/body-fluids/${id}.webp`,
  analysis,
  position: Number(id),
});

test('a vocab progress record is born with the word, its picture and its analysis under the vocab prefix', () => {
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
  assert.equal(data.wordAnalysis, analysis);
  // Never a sentence analysis: no sentence surface may mistake the record for a line.
  assert.equal(data.analysis, undefined);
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
