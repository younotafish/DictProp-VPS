import type { SentenceAnalysis, SentenceData, StoredItem, VocabCard } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { VocabWord } from './vocabCatalog';

/**
 * A themed-vocabulary word favorited into the learner's Notebook. A favorite is an ordinary notebook card —
 * a vocab item, as every saved word is — born with the catalog word's picture and the word card fields its
 * detailed analysis gives (the word's own term in the sentence-lesson contract: its definition, synonyms,
 * antonyms, examples and history). It enters the Notebook and Today's word queue by the one rule both already
 * use (a live word or phrase item), under its own FSRS schedule. What ties it back to its catalog word is
 * data.vocabFavoriteOf, the word's catalog id; the card's own id is that id behind a 'vocab-favorite:'
 * prefix — never a catalog prefix, so the word's theme progress record (vocab-word:<id>, a sentence item)
 * never claims it, and reviewing the card never touches that record. Being derived from the word, two
 * devices favoriting the same word offline save the one card, not two. Taking the favorite away deletes
 * only the card (with the delete's undo). The theme's list favorites from the catalog word; the lesson, from
 * the word's progress record, which carries the same analysis, picture and source.
 */

/** Where a themed word comes from, as its lesson and its favorite say it ('主题词汇 · 衣服部件'). */
export const vocabWordSource = (themeName: string): string => `主题词汇 · ${themeName}`;

/** A favorite's item id: its catalog word's id behind a prefix no catalog progress record uses. */
export const vocabFavoriteItemId = (catalogWordId: string): string => `vocab-favorite:${catalogWordId}`;

/** What a vocab favorite is made from. */
export interface VocabFavoriteDraft {
  catalogWordId: string;
  word: string;
  chinese: string;
  ipa: string;
  /** Where it came from ('主题词汇 · 衣服部件'), as the card's sense label and source marker. */
  source: string;
  analysis: SentenceAnalysis;
  imageUrl: string;
}

/** The draft of a catalog word, for the bookmark on its theme's list. */
export function vocabFavoriteDraft(word: VocabWord): VocabFavoriteDraft {
  return {
    catalogWordId: word.id,
    word: word.word,
    // The analysis's gloss of the word's own term, as the lesson's draft takes it, so either surface saves the same card.
    chinese: word.analysis.terms[0]?.chinese || word.chinese,
    ipa: word.ipa,
    source: vocabWordSource(word.themeName),
    analysis: word.analysis,
    imageUrl: `/${word.image}`,
  };
}

/** The draft of the word a lesson shows, from its progress record's data; null for anything else. */
export function vocabFavoriteDraftFromRecord(data: SentenceData): VocabFavoriteDraft | null {
  if (data.catalogKind !== 'vocab' || !data.catalogSentenceId || !data.analysis?.pronunciation || !data.imageUrl) return null;
  return {
    catalogWordId: data.catalogSentenceId,
    word: data.text,
    chinese: data.analysis.terms[0]?.chinese || data.analysis.translation,
    ipa: data.analysis.pronunciation.fastIpa,
    source: data.sourceSense ?? '',
    analysis: data.analysis,
    imageUrl: data.imageUrl,
  };
}

/** A new favorite of a themed-vocabulary word, before its first review. */
export function createVocabFavoriteItem(
  draft: VocabFavoriteDraft,
  savedAt: number = Date.now(),
): StoredItem {
  const id = vocabFavoriteItemId(draft.catalogWordId);
  const { analysis } = draft;
  const term = analysis.terms.find(entry => entry.term.toLowerCase() === draft.word.toLowerCase()) ?? analysis.terms[0];
  const data: VocabCard = {
    id,
    word: draft.word,
    sense: draft.source,
    chinese: draft.chinese,
    ipa: draft.ipa,
    definition: term?.originalMeaning ?? '',
    synonyms: term?.synonyms ?? [],
    antonyms: term?.antonyms ?? [],
    confusables: [],
    examples: term?.examples ?? [],
    history: term?.historicalEvolution ?? '',
    register: '',
    mnemonic: '',
    imagePrompt: analysis.imagePrompt,
    imageUrl: draft.imageUrl,
    vocabFavoriteOf: draft.catalogWordId,
    vocabFavoriteSource: draft.source,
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
