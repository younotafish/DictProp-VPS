import type { StoredItem } from '../types';
import {
  indexCatalogDeletions, isCatalogDeletionRecord, planCatalogCollectionDeletion, planCatalogLineDeletion,
  visibleCatalogCollections, createCatalogCollectionTombstone, type CatalogDeletionPlan, type CatalogDeletions,
} from './catalogDeletions';
import { createRedNoteProgressItem } from './rednoteProgress';
import type { RedNoteCollection, RedNoteSentence } from './rednoteCatalog';

// RedNote Scenes' deletions: catalogDeletions' rules for kind 'rednote'. A line's favorite (the learner's own
// sentence saved from it, rednoteFavorites.ts) is never deleted with the line or its episode: it is theirs,
// with its own schedule in the Sentences tab, and deleting an episode usually means "done with it", not
// "forget what I kept from it". Loads with the RedNote tab, never with the shell.

export type RedNoteDeletions = CatalogDeletions;

export const isRedNoteDeletionRecord = (item: StoredItem): boolean => isCatalogDeletionRecord(item, 'rednote');

export const indexRedNoteDeletions = (items: readonly StoredItem[]): RedNoteDeletions =>
  indexCatalogDeletions(items, 'rednote');

export const createRedNoteCollectionTombstone = (collectionId: string, now: number = Date.now()): StoredItem =>
  createCatalogCollectionTombstone('rednote', collectionId, now);

/** The episodes as the learner sees them: deleted episodes gone, deleted lines cut from theirs. */
export const visibleRedNoteCollections = (
  collections: readonly RedNoteCollection[],
  deletions: RedNoteDeletions,
): RedNoteCollection[] => visibleCatalogCollections(
  collections, deletions, collection => collection.sentences, (collection, sentences) => ({ ...collection, sentences }),
);

/** Plans deleting one line: its record flagged (a fresh one if the learner has none). */
export function planRedNoteSentenceDeletion(
  items: readonly StoredItem[],
  sentence: RedNoteSentence,
  now: number = Date.now(),
): CatalogDeletionPlan {
  return planCatalogLineDeletion(items, 'rednote', sentence.id, () => createRedNoteProgressItem(sentence, now), now);
}

/** Plans deleting a whole episode: its tombstone. */
export function planRedNoteCollectionDeletion(
  items: readonly StoredItem[],
  collection: RedNoteCollection,
  now: number = Date.now(),
): CatalogDeletionPlan {
  return planCatalogCollectionDeletion(items, 'rednote', collection.id, now);
}
