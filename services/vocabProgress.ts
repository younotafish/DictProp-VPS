import type { StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { VocabWord } from './vocabCatalog';
import { catalogProgressItemId } from './catalogProgressIdentity';
import { catalogStudyItems, indexCatalogProgress, type CatalogProgressIndex } from './catalogProgress';

/**
 * A new progress record for a themed-vocabulary word, as it stands before its first review. Like a RedNote
 * line, a vocab word carries its detailed analysis and its picture in the catalog itself, so the record is
 * born with both: the word card opens on the catalog's analysis (WordAnalysisView) and shows the picture
 * beside the word. The record is a sentence item by the catalog machinery's rule, but it holds no sentence:
 * its text is the word itself, and its analysis rides in `wordAnalysis`, never in `analysis`, so no sentence
 * surface ever mistakes it for a line.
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
      sourceSense: word.themeTitle,
      catalogKind: 'vocab',
      catalogSentenceId: word.id,
      catalogCollectionId: word.themeId,
      catalogTitle: word.themeTitle,
      wordAnalysis: word.analysis,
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
