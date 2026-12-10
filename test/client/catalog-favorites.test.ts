import assert from 'node:assert/strict';
import test from 'node:test';
import { indexCatalogProgress } from '../../services/catalogProgress.ts';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import {
  catalogFavoriteItemId,
  catalogFavoriteKey,
  catalogFavoriteDraftFromCatalogData,
  createCatalogFavoriteItem,
  essayFavoriteDraft,
  indexCatalogFavorites,
  indexCatalogFavoritesOfKind,
  isCatalogFavoriteItem,
  realLifeFavoriteDraft,
} from '../../services/catalogFavorites.ts';
import { isLoopEligible, isOwnSentence } from '../../services/learningLoop/standing.ts';
import { REAL_LIFE_COLLECTIONS } from '../../services/realLifeCatalog.ts';
import { createRealLifeProgressItem } from '../../services/realLifeProgress.ts';
import type { EssaySentence } from '../../services/essayCatalog.ts';
import { createEssayProgressItem } from '../../services/essayProgress.ts';
import { REDNOTE_COLLECTIONS } from '../../services/rednoteCatalog.ts';
import {
  createRedNoteFavoriteItem,
  redNoteFavoriteDraft,
} from '../../services/rednoteFavorites.ts';
import type { SentenceData, StoredItem } from '../../types.ts';

const SAVED_AT = 1_700_000_000_000;

const career = REAL_LIFE_COLLECTIONS[0];
const line = career.sentences.find(sentence => sentence.sectionTitle) ?? career.sentences[0];

const essayLine: EssaySentence = {
  id: 'self-reliance:s0001',
  text: 'Trust thyself: every heart vibrates to that iron string.',
  focus: 'Trust thyself',
  essayId: 'self-reliance',
  essayTitle: 'Self-Reliance',
  author: 'Ralph Waldo Emerson',
  paragraphId: 'self-reliance:p0001',
  markedText: 'Trust thyself: every heart vibrates to that iron string.',
  position: 1,
};

const redNoteLine = REDNOTE_COLLECTIONS[0].sentences[0];

test('a real-life favorite is an ordinary saved sentence under a deterministic id', () => {
  const item = createCatalogFavoriteItem(realLifeFavoriteDraft(line), SAVED_AT);
  const data = item.data as SentenceData;
  assert.equal(item.type, 'sentence');
  assert.equal(data.id, `catalog-favorite:real-life:${line.id}`);
  assert.equal(data.id, catalogFavoriteItemId('real-life', line.id));
  assert.equal(data.catalogFavoriteOf, line.id);
  assert.equal(data.catalogFavoriteKind, 'real-life');
  assert.equal(data.rednoteFavoriteOf, undefined);
  assert.equal(data.text, line.markedText);
  assert.equal(data.sourceWord, line.focus);
  assert.equal(data.sourceSense, `${career.title} · ${line.sectionTitle}`);
  // Not a catalog record: no progress fields, so the saved queue and the Study loop take it in.
  assert.equal(data.catalogKind, undefined);
  assert.equal(data.catalogSentenceId, undefined);
  assert.equal(data.catalogCollectionId, undefined);
  assert.equal(catalogProgressKind(item), null);
  assert.equal(isOwnSentence(item), true);
  assert.equal(isLoopEligible(item), true);
  assert.equal(item.srs.id, data.id);
  assert.equal(item.srs.type, 'sentence');
  assert.equal(isCatalogFavoriteItem(item), true);
});

test('an essay favorite carries the essay and its author as its source label', () => {
  const item = createCatalogFavoriteItem(essayFavoriteDraft(essayLine), SAVED_AT);
  const data = item.data as SentenceData;
  assert.equal(data.id, `catalog-favorite:essay:${essayLine.id}`);
  assert.equal(data.catalogFavoriteOf, essayLine.id);
  assert.equal(data.catalogFavoriteKind, 'essay');
  assert.equal(data.sourceSense, 'Self-Reliance — Ralph Waldo Emerson');
  assert.equal(catalogProgressKind(item), null);
  assert.equal(isLoopEligible(item), true);
});

test('a red note favorite made through the catalog service is the shipped favorite, unchanged', () => {
  const viaCatalog = createCatalogFavoriteItem(
    { kind: 'rednote', ...redNoteFavoriteDraft(redNoteLine) },
    SAVED_AT,
  );
  const viaLegacy = createRedNoteFavoriteItem(redNoteFavoriteDraft(redNoteLine), SAVED_AT);
  assert.deepEqual(viaCatalog, viaLegacy);
  const data = viaCatalog.data as SentenceData;
  assert.equal(data.id, `rednote-favorite:${redNoteLine.id}`);
  assert.equal(data.rednoteFavoriteOf, redNoteLine.id);
  assert.equal(data.catalogFavoriteOf, undefined);
  assert.equal(isCatalogFavoriteItem(viaCatalog), true);
});

test('a red note favorite made through the catalog service carries its line’s recording', () => {
  const recorded = REDNOTE_COLLECTIONS[0].sentences.find(sentence => sentence.audio);
  assert.ok(recorded?.audio, 'the first episode has a recorded line');
  const item = createCatalogFavoriteItem({ kind: 'rednote', ...redNoteFavoriteDraft(recorded) }, SAVED_AT);
  assert.equal((item.data as SentenceData).audioUrl, `/${recorded.audio}`);

  const silent = REDNOTE_COLLECTIONS[0].sentences.find(sentence => !sentence.audio);
  assert.ok(silent, 'the first episode also has a line with no recording');
  const silentItem = createCatalogFavoriteItem({ kind: 'rednote', ...redNoteFavoriteDraft(silent) }, SAVED_AT);
  assert.equal((silentItem.data as SentenceData).audioUrl, undefined);
});

test('the review toggle rebuilds the draft from a catalog progress record, for every kind', () => {
  const realLifeRecord = createRealLifeProgressItem(line, 1);
  const realLifeDraft = catalogFavoriteDraftFromCatalogData(realLifeRecord.data as SentenceData);
  assert.ok(realLifeDraft);
  assert.equal(realLifeDraft.kind, 'real-life');
  assert.equal(realLifeDraft.catalogSentenceId, line.id);
  assert.equal(realLifeDraft.sourceSense, `${career.title} · ${line.sectionTitle}`);

  const essayRecord = createEssayProgressItem(essayLine, 1);
  const essayDraft = catalogFavoriteDraftFromCatalogData(essayRecord.data as SentenceData);
  assert.ok(essayDraft);
  assert.equal(essayDraft.kind, 'essay');
  assert.equal(essayDraft.catalogSentenceId, essayLine.id);
  assert.equal(essayDraft.sourceSense, 'Self-Reliance — Ralph Waldo Emerson');

  const redNoteRecordData = {
    id: `rednote:${REDNOTE_COLLECTIONS[0].id}:${redNoteLine.id}`,
    text: redNoteLine.text,
    sourceWord: redNoteLine.focus,
    sourceSense: redNoteLine.speaker ?? '',
    catalogKind: 'rednote',
    catalogSentenceId: redNoteLine.id,
    catalogCollectionId: REDNOTE_COLLECTIONS[0].id,
    catalogTitle: REDNOTE_COLLECTIONS[0].title,
    analysis: redNoteLine.analysis,
    imageUrl: `/${redNoteLine.image}`,
  } satisfies SentenceData;
  const redNoteDraft = catalogFavoriteDraftFromCatalogData(redNoteRecordData);
  assert.ok(redNoteDraft);
  assert.equal(redNoteDraft.kind, 'rednote');
  assert.deepEqual(redNoteDraft.analysis, redNoteLine.analysis);

  const ordinary: SentenceData = { id: 'plain', text: 'A sentence of my own.', sourceWord: '' };
  assert.equal(catalogFavoriteDraftFromCatalogData(ordinary), null);
  const favorite = createCatalogFavoriteItem(realLifeFavoriteDraft(line), SAVED_AT);
  assert.equal(catalogFavoriteDraftFromCatalogData(favorite.data as SentenceData), null, 'a favorite is not itself a catalog record');
});

test('the index holds every kind, keyed apart, and nothing else', () => {
  const realLifeFavorite = createCatalogFavoriteItem(realLifeFavoriteDraft(line), SAVED_AT);
  const essayFavorite = createCatalogFavoriteItem(essayFavoriteDraft(essayLine), SAVED_AT);
  const legacyRedNoteFavorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(redNoteLine), SAVED_AT);
  const deletedFavorite: StoredItem = { ...essayFavorite, isDeleted: true, data: { ...(essayFavorite.data as SentenceData), id: 'catalog-favorite:essay:gone', catalogFavoriteOf: 'gone' } };
  const progressRecord = createRealLifeProgressItem(line, 1);
  const ordinary: StoredItem = {
    ...realLifeFavorite,
    data: { id: 'plain', text: 'Mine.', sourceWord: '' } as SentenceData,
  };

  const index = indexCatalogFavorites([realLifeFavorite, essayFavorite, legacyRedNoteFavorite, deletedFavorite, progressRecord, ordinary]);
  assert.deepEqual(
    [...index.keys()].sort(),
    [
      catalogFavoriteKey('essay', essayLine.id),
      catalogFavoriteKey('real-life', line.id),
      catalogFavoriteKey('rednote', redNoteLine.id),
    ],
  );
  assert.equal(index.get(catalogFavoriteKey('rednote', redNoteLine.id)), legacyRedNoteFavorite);

  const realLifeOnly = indexCatalogFavoritesOfKind([realLifeFavorite, essayFavorite], 'real-life');
  assert.deepEqual([...realLifeOnly.keys()], [line.id]);
  assert.equal(realLifeOnly.get(line.id), realLifeFavorite);
});

test('the same catalog id in two catalogs favorites twice, without a collision', () => {
  const sharedId = 'shared:s0001';
  const fromRealLife = createCatalogFavoriteItem(
    { ...realLifeFavoriteDraft(line), catalogSentenceId: sharedId },
    SAVED_AT,
  );
  const fromEssay = createCatalogFavoriteItem(
    { ...essayFavoriteDraft(essayLine), catalogSentenceId: sharedId },
    SAVED_AT,
  );
  assert.notEqual(fromRealLife.data.id, fromEssay.data.id);
  const index = indexCatalogFavorites([fromRealLife, fromEssay]);
  assert.equal(index.size, 2);
  assert.equal(index.get(catalogFavoriteKey('real-life', sharedId)), fromRealLife);
  assert.equal(index.get(catalogFavoriteKey('essay', sharedId)), fromEssay);
});

test('a favorite never reads as its catalog\'s progress, and progress never reads as a favorite', () => {
  const favorite = createCatalogFavoriteItem(realLifeFavoriteDraft(line), SAVED_AT);
  const record = createRealLifeProgressItem(line, 1);
  assert.notEqual(favorite.data.id, record.data.id);
  // Deleting the favorite (the unfavorite path) touches only the favorite's own id.
  assert.equal(indexCatalogProgress([favorite, record], 'real-life').size, 1);
  assert.equal(indexCatalogFavorites([favorite, record]).size, 1);
  assert.equal(indexCatalogFavorites([{ ...favorite, isDeleted: true }]).size, 0);
});
