import assert from 'node:assert/strict';
import test from 'node:test';
import type { SentenceAnalysis, SentenceData, StoredItem } from '../../types.ts';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { isLoopEligible, isOwnSentence } from '../../services/learningLoop/standing.ts';
import { createRedNoteProgressItem } from '../../services/rednoteProgress.ts';
import type { RedNoteSentence } from '../../services/rednoteCatalog.ts';
import {
  createRedNoteFavoriteItem,
  indexRedNoteFavorites,
  isRedNoteFavoriteItem,
  redNoteFavoriteDraft,
  redNoteFavoriteDraftFromCatalogData,
  redNoteFavoriteItemId,
} from '../../services/rednoteFavorites.ts';

const analysis = { translation: '……' } as unknown as SentenceAnalysis;

const line = (overrides: Partial<RedNoteSentence> = {}): RedNoteSentence => ({
  id: 'betty-ep01:03',
  collectionId: 'betty-ep01',
  collectionTitle: '冰箱里的灾难',
  source: 'betty',
  text: 'The stench is unbearable.',
  markedText: 'The {{stench}} is unbearable.',
  ipa: '/ðə stɛntʃ ɪz ʌnˈbɛrəbəl/',
  image: 'rednote/betty-ep01/03.webp',
  sourcePanels: [3],
  focus: 'stench',
  analysis,
  position: 3,
  ...overrides,
});

test('a favorite is an ordinary saved sentence tied to its line, under an id of its own', () => {
  const favorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(line()), 1234);
  assert.equal(favorite.type, 'sentence');
  assert.equal(favorite.savedAt, 1234);
  assert.equal(favorite.data.id, 'rednote-favorite:betty-ep01:03');
  assert.equal(redNoteFavoriteItemId('betty-ep01:03'), favorite.data.id);
  const data = favorite.data as SentenceData;
  assert.equal(data.text, 'The {{stench}} is unbearable.');
  assert.equal(data.sourceWord, 'stench');
  assert.equal(data.sourceSense, '冰箱里的灾难');
  assert.equal(data.rednoteFavoriteOf, 'betty-ep01:03');
  assert.equal(data.analysis, analysis);
  assert.equal(data.imageUrl, '/rednote/betty-ep01/03.webp');
  // None of the catalog fields: no catalog claims the favorite as a progress record.
  assert.equal(data.catalogKind, undefined);
  assert.equal(data.catalogSentenceId, undefined);
  assert.equal(data.catalogCollectionId, undefined);
  assert.equal(favorite.srs?.id, favorite.data.id);
  assert.equal(favorite.srs?.totalReviews, 0);
});

test('a favorite joins the Sentences queue and Today\u2019s loop, as any saved sentence does', () => {
  const favorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(line()));
  // The queue split in useLibraryViews puts a sentence with no catalog kind in the saved queue.
  assert.equal(catalogProgressKind(favorite), null);
  assert.ok(isOwnSentence(favorite));
  assert.ok(isLoopEligible(favorite));
  // Its line's progress record stays a record of its own, untouched by the favorite.
  const record = createRedNoteProgressItem(line());
  assert.equal(catalogProgressKind(record), 'rednote');
  assert.ok(!isOwnSentence(record));
  assert.ok(!isLoopEligible(record));
});

test('the draft names the speaker with the collection, as the progress record\u2019s source line does', () => {
  assert.equal(redNoteFavoriteDraft(line()).sourceSense, '冰箱里的灾难');
  assert.equal(redNoteFavoriteDraft(line({ speaker: 'Betty' })).sourceSense, '冰箱里的灾难 · Betty');
});

test('the lesson\u2019s draft comes from a RedNote record\u2019s data, and from nothing else', () => {
  const record = createRedNoteProgressItem(line({ speaker: 'Betty' }));
  const draft = redNoteFavoriteDraftFromCatalogData(record.data as SentenceData);
  assert.ok(draft);
  assert.equal(draft.catalogSentenceId, 'betty-ep01:03');
  assert.equal(draft.text, (record.data as SentenceData).text);
  assert.equal(draft.focus, 'stench');
  assert.equal(draft.sourceSense, '冰箱里的灾难 · Betty');
  assert.equal(draft.imageUrl, '/rednote/betty-ep01/03.webp');
  // An ordinary saved sentence, and another catalog's record, make no draft.
  const ordinary: SentenceData = { id: 's-1', text: 'Hello.', sourceWord: 'hello' };
  assert.equal(redNoteFavoriteDraftFromCatalogData(ordinary), null);
  const realLife: SentenceData = {
    id: 'real-life-sentence:c:s:01', text: 'A line.', sourceWord: 'line', catalogKind: 'real-life',
    catalogSentenceId: 'c:s:01', catalogCollectionId: 'c', analysis, imageUrl: '/x.webp',
  };
  assert.equal(redNoteFavoriteDraftFromCatalogData(realLife), null);
  // A RedNote record without its analysis or frame makes none either.
  const bare: SentenceData = {
    id: 'rednote-sentence:betty-ep01:03', text: 'A line.', sourceWord: 'line', catalogKind: 'rednote',
    catalogSentenceId: 'betty-ep01:03', catalogCollectionId: 'betty-ep01',
  };
  assert.equal(redNoteFavoriteDraftFromCatalogData(bare), null);
});

test('the favorites index keys live favorites by their line, and nothing else', () => {
  const favorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(line()));
  const other = createRedNoteFavoriteItem(redNoteFavoriteDraft(line({
    id: 'live-lep002:05', collectionId: 'live-lep002', collectionTitle: '酒店入住',
  })));
  const deleted: StoredItem = { ...createRedNoteFavoriteItem(redNoteFavoriteDraft(line({
    id: 'live-lep003:01', collectionId: 'live-lep003', collectionTitle: '机场',
  }))), isDeleted: true };
  const ordinary: StoredItem = {
    type: 'sentence',
    data: { id: 's-1', text: 'Hello.', sourceWord: 'hello' },
    savedAt: 1,
    srs: favorite.srs,
  };
  const record = createRedNoteProgressItem(line());
  const index = indexRedNoteFavorites([favorite, other, deleted, ordinary, record]);
  assert.deepEqual([...index.keys()], ['betty-ep01:03', 'live-lep002:05']);
  assert.equal(index.get('betty-ep01:03'), favorite);
  assert.ok(isRedNoteFavoriteItem(favorite));
  assert.ok(!isRedNoteFavoriteItem(deleted));
  assert.ok(!isRedNoteFavoriteItem(ordinary));
  assert.ok(!isRedNoteFavoriteItem(record));
});

test('a line’s recording rides into its progress record and its favorite, and back out of a record into a draft', () => {
  const recorded = line({ audio: 'rednote-audio/betty-ep01/03.mp3' });
  const record = createRedNoteProgressItem(recorded);
  assert.equal((record.data as SentenceData).audioUrl, '/rednote-audio/betty-ep01/03.mp3');

  const favorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(recorded), 1234);
  assert.equal((favorite.data as SentenceData).audioUrl, '/rednote-audio/betty-ep01/03.mp3');

  const draft = redNoteFavoriteDraftFromCatalogData(record.data as SentenceData);
  assert.equal(draft?.audioUrl, '/rednote-audio/betty-ep01/03.mp3', 'the lesson’s draft keeps the recording');

  const silent = line();
  assert.equal((createRedNoteProgressItem(silent).data as SentenceData).audioUrl, undefined);
  assert.equal((createRedNoteFavoriteItem(redNoteFavoriteDraft(silent)).data as SentenceData).audioUrl, undefined);
  assert.equal(redNoteFavoriteDraftFromCatalogData(createRedNoteProgressItem(silent).data as SentenceData)?.audioUrl, undefined);
});
