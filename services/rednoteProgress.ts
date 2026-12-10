import type { StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { RedNoteSentence } from './rednoteCatalog';
import { catalogProgressItemId } from './catalogProgressIdentity';
import { catalogStudyItems, indexCatalogProgress, type CatalogProgressIndex } from './catalogProgress';

/**
 * A new progress record for a RedNote line, as it stands before its first review. Unlike a Real Life line, a
 * RedNote line carries its detailed analysis and its frame in the catalog itself, so the record is born with
 * both: the lesson opens on the catalog's analysis (SentenceAnalysisView) and shows the frame beside the
 * sentence, and the enrichment pool is never asked for either (useSentenceEnrichment skips a sentence that
 * already has a detailed analysis and a picture).
 */
export function createRedNoteProgressItem(
  sentence: RedNoteSentence,
  savedAt: number = Date.now(),
): StoredItem {
  const id = catalogProgressItemId('rednote', sentence.id);
  return {
    type: 'sentence',
    data: {
      id,
      text: sentence.markedText,
      sourceWord: sentence.focus,
      sourceSense: sentence.speaker ? `${sentence.collectionTitle} · ${sentence.speaker}` : sentence.collectionTitle,
      catalogKind: 'rednote',
      catalogSentenceId: sentence.id,
      catalogCollectionId: sentence.collectionId,
      catalogTitle: sentence.collectionTitle,
      analysis: sentence.analysis,
      imageUrl: `/${sentence.image}`,
      ...(sentence.audio ? { audioUrl: `/${sentence.audio}` } : {}),
    },
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

export function indexRedNoteProgress(items: readonly StoredItem[]): CatalogProgressIndex {
  return indexCatalogProgress(items, 'rednote');
}

/** The items a run over RedNote lines opens; a line never stored gets a new record saved at `savedAt`. */
export function buildRedNoteStudyItems(
  sentences: readonly RedNoteSentence[],
  index: CatalogProgressIndex,
  savedAt: number = Date.now(),
): StoredItem[] {
  return catalogStudyItems(sentences, index, sentence => createRedNoteProgressItem(sentence, savedAt));
}
