import type { SentenceAnalysis, SentenceData, StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { RedNoteSentence } from './rednoteCatalog';

/**
 * A RedNote line favorited into the learner's own library. A favorite is an ordinary saved sentence — the
 * library's own storage and sync hold it, as they hold every item — born with the catalog's analysis and
 * frame, like a RedNote progress record (rednoteProgress.ts), but under an id of its own and with no catalog
 * fields: catalogProgressKind leaves it alone, so the Sentences tab's queue takes it, and isOwnSentence takes
 * it too, so Today's loop plans it with the learner's other sentences, each under its own FSRS schedule.
 * Reviewing it never touches the line's RedNote progress record, and the record never touches it.
 *
 * What ties a favorite back to its line is data.rednoteFavoriteOf, the line's catalog id. The item's own id
 * is that id behind a 'rednote-favorite:' prefix — never a catalog prefix, so no catalog claims it — and
 * being derived from the line, two devices favoriting the same line offline save the one item, not two.
 */

/** What a favorite is made from: the line's catalog id, its text and focus, and what its Sentences row says. */
export interface RedNoteFavoriteDraft {
  /** The line's catalog id ('<collection id>:<line number>'), as RedNoteSentence.id. */
  catalogSentenceId: string;
  /** The line's complete sentence, with its focus marked, as the progress record's text. */
  text: string;
  focus: string;
  /** The line's collection, and its speaker where it has one: the Sentences row's source line. */
  sourceSense: string;
  analysis: SentenceAnalysis;
  /** The line's frame, as the progress record's imageUrl ('/rednote/<collection id>/<line number>.webp'). */
  imageUrl: string;
  /** The line's original recording, where it has one, as the record's audioUrl ('/rednote-audio/<collection id>/<line number>.mp3'). */
  audioUrl?: string;
  /** The catalog analysis version the draft's analysis is (RedNoteSentence.analysisRev). */
  analysisRev?: string;
}

/** A favorite's item id: its line's catalog id behind a prefix no catalog progress record uses. */
export const redNoteFavoriteItemId = (catalogSentenceId: string): string =>
  `rednote-favorite:${catalogSentenceId}`;

/** A new favorite of a RedNote line, before its first review. */
export function createRedNoteFavoriteItem(
  draft: RedNoteFavoriteDraft,
  savedAt: number = Date.now(),
): StoredItem {
  const id = redNoteFavoriteItemId(draft.catalogSentenceId);
  return {
    type: 'sentence',
    data: {
      id,
      text: draft.text,
      sourceWord: draft.focus,
      sourceSense: draft.sourceSense,
      rednoteFavoriteOf: draft.catalogSentenceId,
      analysis: draft.analysis,
      ...(draft.analysisRev ? { catalogAnalysisRev: draft.analysisRev } : {}),
      imageUrl: draft.imageUrl,
      ...(draft.audioUrl ? { audioUrl: draft.audioUrl } : {}),
    },
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

/** The draft of a catalog line, for the favorite button on its episode's list. */
export function redNoteFavoriteDraft(sentence: RedNoteSentence): RedNoteFavoriteDraft {
  return {
    catalogSentenceId: sentence.id,
    text: sentence.markedText,
    focus: sentence.focus,
    sourceSense: sentence.speaker ? `${sentence.collectionTitle} · ${sentence.speaker}` : sentence.collectionTitle,
    analysis: sentence.analysis,
    imageUrl: `/${sentence.image}`,
    ...(sentence.audio ? { audioUrl: `/${sentence.audio}` } : {}),
    ...(sentence.analysisRev ? { analysisRev: sentence.analysisRev } : {}),
  };
}

/**
 * The draft of the line a RedNote lesson shows, from its progress record's data (the lesson holds no catalog
 * sentence, only the record). Null for anything that isn't a RedNote line's record, or one without the
 * analysis and frame a favorite is born with.
 */
export function redNoteFavoriteDraftFromCatalogData(data: SentenceData): RedNoteFavoriteDraft | null {
  if (data.catalogKind !== 'rednote' || !data.catalogSentenceId || !data.analysis || !data.imageUrl) return null;
  return {
    catalogSentenceId: data.catalogSentenceId,
    text: data.text,
    focus: data.sourceWord,
    sourceSense: data.sourceSense ?? data.catalogTitle ?? '',
    analysis: data.analysis,
    imageUrl: data.imageUrl,
    ...(data.audioUrl ? { audioUrl: data.audioUrl } : {}),
    ...(data.catalogAnalysisRev ? { analysisRev: data.catalogAnalysisRev } : {}),
  };
}

/** Whether an item is a live RedNote favorite: a sentence the favorite field ties to a line, not deleted. */
export function isRedNoteFavoriteItem(item: StoredItem): boolean {
  if (item.type !== 'sentence' || item.isDeleted) return false;
  const favoriteOf = (item.data as SentenceData).rednoteFavoriteOf;
  return typeof favoriteOf === 'string' && favoriteOf.length > 0;
}

/** The learner's RedNote favorites, by the catalog id of the line each was favorited from. */
export function indexRedNoteFavorites(items: readonly StoredItem[]): ReadonlyMap<string, StoredItem> {
  const index = new Map<string, StoredItem>();
  for (const item of items) {
    if (!isRedNoteFavoriteItem(item)) continue;
    const catalogSentenceId = (item.data as SentenceData).rednoteFavoriteOf as string;
    if (!index.has(catalogSentenceId)) index.set(catalogSentenceId, item);
  }
  return index;
}
