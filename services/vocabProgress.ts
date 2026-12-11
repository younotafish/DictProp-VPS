import type { SentenceData, StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { VocabWord } from './vocabCatalog';
import { vocabWordSource } from './vocabFavorites';
import { catalogProgressItemId } from './catalogProgressIdentity';
import { catalogStudyItems, indexCatalogProgress, type CatalogProgressIndex } from './catalogProgress';


/**
 * A new progress record for a themed-vocabulary word, as it stands before its first review. A word opens in
 * the same lesson as a RedNote line (views/detail/SentenceReviewView), so its record is a RedNote record's
 * twin: its text is the word, and it is born with the catalog's detailed analysis (the sentence-lesson
 * contract, in `analysis`) and the word's picture, so the lesson shows both and the enrichment pool is never
 * asked for either.
 */
export function createVocabProgressItem(
  word: VocabWord,
  savedAt: number = Date.now(),
): StoredItem {
  const id = catalogProgressItemId('vocab', word.id);
  return {
    type: 'sentence',
    data: {
      id,
      text: word.word,
      sourceWord: word.word,
      sourceSense: vocabWordSource(word.themeName),
      catalogKind: 'vocab',
      catalogSentenceId: word.id,
      catalogCollectionId: word.themeId,
      catalogTitle: word.themeTitle,
      analysis: word.analysis,
      ...(word.analysisRev ? { catalogAnalysisRev: word.analysisRev } : {}),
      imageUrl: `/${word.image}`,
    },
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

export function indexVocabProgress(items: readonly StoredItem[]): CatalogProgressIndex {
  return indexCatalogProgress(items, 'vocab');
}

/** The items a run over a theme's words opens; a word never stored gets a new record saved at `savedAt`. */
export function buildVocabStudyItems(
  words: readonly VocabWord[],
  index: CatalogProgressIndex,
  savedAt: number = Date.now(),
): StoredItem[] {
  return catalogStudyItems(words, index, word => createVocabProgressItem(word, savedAt));
}

/**
 * The copy of a word's progress record with the word's current catalog analysis, or null when it already has
 * it (or isn't one, or its word is gone or deleted). Records born before words opened in the sentence lesson
 * carry the old word-card analysis in `wordAnalysis` and the theme's title as their source; this copy drops
 * the one and puts the word's source in place of the other. A record whose picture is no longer the word's (the poster
crops gave way to photos) takes the current one too. The schedule and everything else stay as they are.
 */
export function withCurrentVocabAnalysis(
  item: StoredItem,
  wordsById: ReadonlyMap<string, VocabWord>,
): StoredItem | null {
  if (item.type !== 'sentence' || item.isDeleted) return null;
  const data = item.data as SentenceData & { wordAnalysis?: unknown };
  if (data.catalogKind !== 'vocab' || data.catalogDeleted || !data.catalogSentenceId) return null;
  const word = wordsById.get(data.catalogSentenceId);
  if (!word?.analysisRev) return null;
  const imageUrl = `/${word.image}`;
  if (data.catalogAnalysisRev === word.analysisRev && !('wordAnalysis' in data) && data.imageUrl === imageUrl) return null;
  const { wordAnalysis: _old, ...rest } = data;
  return {
    ...item,
    data: {
      ...rest,
      analysis: word.analysis,
      catalogAnalysisRev: word.analysisRev,
      sourceSense: vocabWordSource(word.themeName),
      imageUrl,
    },
  };
}
