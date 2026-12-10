import type { CatalogProgressIndex } from '../../services/catalogProgress';
import type { VocabWord } from '../../services/vocabCatalog';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { matchesReviewFilter } from '../../services/sentenceReviewState';
import { normalizeSearchText } from '../../services/searchText';

/** What narrows a theme's list: a review chip and the search box. */
export interface VocabListScope {
  reviewFilter: SentenceReviewFilter;
  query: string;
}

/**
 * A theme's words that match the review chip and the search, in catalog order. The search finds its text in a
 * word or its Chinese, ignoring case, accents, curly quotes and dashes — the RedNote list's rule (rednoteFilter).
 */
export function filterVocabWords(
  words: readonly VocabWord[],
  { reviewFilter, query }: VocabListScope,
  progressIndex: CatalogProgressIndex,
  now: number,
): VocabWord[] {
  const normalizedQuery = normalizeSearchText(query.trim());
  return words.filter(word => {
    if (!matchesReviewFilter(progressIndex.get(word.id)?.srs, reviewFilter, now)) return false;
    if (!normalizedQuery) return true;
    return normalizeSearchText(`${word.word} ${word.chinese}`).includes(normalizedQuery);
  });
}
