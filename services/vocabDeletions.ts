import type { StoredItem } from '../types';
import {
  indexCatalogDeletions, planCatalogCollectionDeletion, planCatalogLineDeletion, visibleCatalogCollections,
  type CatalogDeletionPlan, type CatalogDeletions,
} from './catalogDeletions';
import { createVocabProgressItem } from './vocabProgress';
import type { VocabTheme, VocabWord } from './vocabCatalog';

// The themed Vocabulary's deletions: catalogDeletions' rules for kind 'vocab'. A word's favorites — its
// Notebook card and its first example in the Sentences tab (vocabFavorites.ts) — are the learner's own and
// stay, as a RedNote line's favorite stays when the line goes.

export const indexVocabDeletions = (items: readonly StoredItem[]): CatalogDeletions => indexCatalogDeletions(items, 'vocab');

/** The themes as the learner sees them: deleted themes gone, deleted words cut from theirs. */
export const visibleVocabThemes = (themes: readonly VocabTheme[], deletions: CatalogDeletions): VocabTheme[] =>
  visibleCatalogCollections(themes, deletions, theme => theme.words, (theme, words) => ({ ...theme, words }));

/** Plans deleting one word: its progress record flagged (a fresh one if the learner has none). */
export function planVocabWordDeletion(items: readonly StoredItem[], word: VocabWord, now: number = Date.now()): CatalogDeletionPlan {
  return planCatalogLineDeletion(items, 'vocab', word.id, () => createVocabProgressItem(word, now), now);
}

/** Plans deleting a whole theme: its tombstone. */
export function planVocabThemeDeletion(items: readonly StoredItem[], theme: VocabTheme, now: number = Date.now()): CatalogDeletionPlan {
  return planCatalogCollectionDeletion(items, 'vocab', theme.id, now);
}
