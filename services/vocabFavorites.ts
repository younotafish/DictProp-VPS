import type { StoredItem, VocabCard } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { VocabTheme, VocabWord } from './vocabCatalog';

/**
 * A themed-vocabulary word favorited into the learner's Notebook. A favorite is an ordinary notebook card —
 * a vocab item, as every saved word is — born with the catalog word's picture and its detailed analysis
 * (data.wordAnalysis), so the card opens on the same sections the word card's back shows. It enters the
 * Notebook and Today's word queue by the one rule both already use (a live word or phrase item), under its
 * own FSRS schedule: no queue of its own was built for it. What ties it back to its catalog word is
 * data.vocabFavoriteOf, the word's catalog id; the card's own id is that id behind a 'vocab-favorite:'
 * prefix — never a catalog prefix, so the word's theme progress record (vocab-word:<id>, a sentence item)
 * never claims it, and reviewing the card never touches that record. Being derived from the word, two
 * devices favoriting the same word offline save the one card, not two. Taking the favorite away deletes
 * only the card (with the delete's undo).
 */

/** A favorite's item id: its catalog word's id behind a prefix no catalog progress record uses. */
export const vocabFavoriteItemId = (catalogWordId: string): string => `vocab-favorite:${catalogWordId}`;

/** Where a favorite came from, as the card's sense label and source marker say it ('主题词汇 · 衣服部件'). */
export const vocabFavoriteSource = (theme: VocabTheme): string => `主题词汇 · ${theme.theme}`;

/** A new favorite of a themed-vocabulary word, before its first review. */
export function createVocabFavoriteItem(
  theme: VocabTheme,
  word: VocabWord,
  savedAt: number = Date.now(),
): StoredItem {
  const id = vocabFavoriteItemId(word.id);
  const source = vocabFavoriteSource(theme);
  const { analysis } = word;
  const data: VocabCard = {
    id,
    word: word.word,
    sense: source,
    chinese: word.chinese,
    ipa: word.ipa,
    definition: analysis.definition,
    forms: analysis.forms,
    wordFamily: analysis.wordFamily,
    synonyms: analysis.synonyms,
    antonyms: analysis.antonyms,
    confusables: analysis.confusables,
    examples: analysis.examples,
    history: analysis.history,
    register: `${analysis.register.level} — ${analysis.register.explanation}`,
    mnemonic: analysis.mnemonic,
    imagePrompt: analysis.imagePrompt,
    imageUrl: `/${word.image}`,
    vocabFavoriteOf: word.id,
    vocabFavoriteSource: source,
    wordAnalysis: analysis,
  };
  return {
    type: 'vocab',
    data,
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'vocab'),
  };
}

/** Whether an item is a live vocab favorite: a notebook card the favorite field ties to a catalog word, not deleted. */
export function isVocabFavoriteItem(item: StoredItem): boolean {
  if (item.type !== 'vocab' || item.isDeleted) return false;
  const favoriteOf = (item.data as VocabCard).vocabFavoriteOf;
  return typeof favoriteOf === 'string' && favoriteOf.length > 0;
}

/** The learner's vocab favorites, by the catalog id of the word each was favorited from. */
export function indexVocabFavorites(items: readonly StoredItem[]): ReadonlyMap<string, StoredItem> {
  const index = new Map<string, StoredItem>();
  for (const item of items) {
    if (!isVocabFavoriteItem(item)) continue;
    const catalogWordId = (item.data as VocabCard).vocabFavoriteOf as string;
    if (!index.has(catalogWordId)) index.set(catalogWordId, item);
  }
  return index;
}
