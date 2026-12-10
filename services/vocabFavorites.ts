import type { SentenceData, StoredItem, VocabCard } from '../types';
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
 *
 * The word's first example can be favorited too, into the Sentences tab: see the example favorites at
 * the foot of this file, a saved sentence under the same discipline (a deterministic id, one marker
 * field, no catalog fields).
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

/**
 * A themed word's first example, favorited into the Sentences tab from the word card's back — the
 * sentence counterpart of the word favorite above. A native word card's example is saved through
 * makeSentenceStoredItem under a fresh random id, with the card's saved check done by text; a catalog
 * word needs its favorite to be findable again by the word, so this one takes the catalog favorites'
 * shape instead (services/catalogFavorites.ts): a user-owned sentence under a deterministic id, its
 * source the word and the theme's label, and one marker field, data.vocabExampleFavoriteOf, tying it
 * back to its catalog word. It carries none of the catalog fields, so the Sentences tab's saved queue
 * and Today's loop take it as any saved sentence (isOwnSentence), under its own FSRS schedule, and the
 * word's theme progress record (vocab-word:<id>) never claims it. Born with no analysis, it is one of
 * the saved sentences the Mac's enrichment cycle picks out of the corpus export (every live,
 * unarchived sentence item whose analysis is incomplete), so the cycle writes its analysis and image
 * as it does any saved sentence's. Only the first example is favorited: the word's other example stays
 * on the card, as the learner's one-sentence-per-word rule has it. Taking the favorite away deletes
 * only this item (with the delete's undo); the word favorite and the progress record are untouched.
 */

/** An example favorite's item id: its catalog word's id behind a prefix of its own. */
export const vocabExampleFavoriteItemId = (catalogWordId: string): string =>
  `vocab-example-favorite:${catalogWordId}`;

/** A new favorite of a themed word's first example, before its first review. */
export function createVocabExampleFavoriteItem(
  theme: VocabTheme,
  word: VocabWord,
  savedAt: number = Date.now(),
): StoredItem {
  const id = vocabExampleFavoriteItemId(word.id);
  const data: SentenceData = {
    id,
    text: word.analysis.examples[0],
    sourceWord: word.word,
    sourceSense: vocabFavoriteSource(theme),
    vocabExampleFavoriteOf: word.id,
  };
  return {
    type: 'sentence',
    data,
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

/** Whether an item is a live vocab example favorite: a saved sentence the marker field ties to a catalog word, not deleted. */
export function isVocabExampleFavoriteItem(item: StoredItem): boolean {
  if (item.type !== 'sentence' || item.isDeleted) return false;
  const favoriteOf = (item.data as SentenceData).vocabExampleFavoriteOf;
  return typeof favoriteOf === 'string' && favoriteOf.length > 0;
}

/** The learner's vocab example favorites, by the catalog id of the word each was favorited from. */
export function indexVocabExampleFavorites(items: readonly StoredItem[]): ReadonlyMap<string, StoredItem> {
  const index = new Map<string, StoredItem>();
  for (const item of items) {
    if (!isVocabExampleFavoriteItem(item)) continue;
    const catalogWordId = (item.data as SentenceData).vocabExampleFavoriteOf as string;
    if (!index.has(catalogWordId)) index.set(catalogWordId, item);
  }
  return index;
}
