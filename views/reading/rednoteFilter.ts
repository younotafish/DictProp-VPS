import type { CatalogProgressIndex } from '../../services/catalogProgress';
import type { RedNoteSentence } from '../../services/rednoteCatalog';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { matchesReviewFilter } from '../../services/sentenceReviewState';
import { normalizeSearchText } from '../../services/searchText';

/** What narrows an episode's list: a review chip and the search box. */
export interface RedNoteListScope {
  reviewFilter: SentenceReviewFilter;
  query: string;
}

/**
 * An episode's lines that match the review chip and the search, in catalog order. The search finds its text
 * anywhere in a line, its studied phrase or its speaker, ignoring case, accents, curly quotes and dashes.
 */
export function filterRedNoteSentences(
  sentences: readonly RedNoteSentence[],
  { reviewFilter, query }: RedNoteListScope,
  progressIndex: CatalogProgressIndex,
  now: number,
): RedNoteSentence[] {
  const normalizedQuery = normalizeSearchText(query.trim());
  return sentences.filter(sentence => {
    if (!matchesReviewFilter(progressIndex.get(sentence.id)?.srs, reviewFilter, now)) return false;
    if (!normalizedQuery) return true;
    return normalizeSearchText(`${sentence.text} ${sentence.focus} ${sentence.speaker ?? ''}`).includes(normalizedQuery);
  });
}
