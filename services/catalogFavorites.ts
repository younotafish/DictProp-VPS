import type { SentenceData, StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import type { CatalogKind } from './catalogProgressIdentity';
import type { RealLifeSentence } from './realLifeCatalog';
import type { EssaySentence } from './essayCatalog';
import type { RedNoteSentence } from './rednoteCatalog';
import {
  createRedNoteFavoriteItem,
  isRedNoteFavoriteItem,
  redNoteFavoriteDraft,
  redNoteFavoriteDraftFromCatalogData,
  redNoteFavoriteItemId,
  type RedNoteFavoriteDraft,
} from './rednoteFavorites';

/**
 * A catalog line favorited into the learner's own library, for every sentence catalog: Real Life, the
 * Essays and RedNote Scenes. RedNote came first (services/rednoteFavorites.ts) and keeps its shipped shape
 * — the item id 'rednote-favorite:<line id>' and the data field rednoteFavoriteOf — so favorites saved
 * before this generalization are read and written exactly as they were. The other catalogs take the same
 * mechanism under their own shape: the item id 'catalog-favorite:<kind>:<sentence id>' and the fields
 * catalogFavoriteOf / catalogFavoriteKind. Either way a favorite is an ordinary saved sentence with no
 * catalog fields, so catalogProgressKind leaves it alone, the Sentences tab's queue takes it, and
 * isOwnSentence takes it too, so Today's loop plans it with the learner's other sentences, each under its
 * own FSRS schedule. Reviewing it never touches the line's catalog progress record, and the record never
 * touches it; taking the favorite away deletes only the favorite (with the delete's undo).
 */

/** The sentence catalogs a line can be favorited from (the themed Vocabulary's words are not sentences). */
export type CatalogFavoriteKind = Exclude<CatalogKind, 'vocab'>;

/** What a favorite is made from: its catalog, the line's catalog id, its text and focus, and its source line. */
export interface CatalogFavoriteDraft {
  kind: CatalogFavoriteKind;
  /** The line's catalog id, as its catalog names it (RealLifeSentence.id, EssaySentence.id, RedNoteSentence.id). */
  catalogSentenceId: string;
  /** The line's complete sentence, with its focus marked, as the progress record's text. */
  text: string;
  focus: string;
  /** Where the line lives, as its Sentences row says it: the collection and section, the essay and author, or the episode. */
  sourceSense: string;
  /** The line's detailed analysis, when its catalog carries one (RedNote lines do; the others don't). */
  analysis?: RedNoteFavoriteDraft['analysis'];
  /** The line's picture, when its catalog carries one (RedNote frames), as the progress record's imageUrl. */
  imageUrl?: string;
  /** The line's original recording, when it has one (RedNote lines only), as the record's audioUrl. */
  audioUrl?: string;
  /** The catalog analysis version of `analysis` (RedNote lines only), stamped on the favorite. */
  analysisRev?: string;
}

/**
 * A favorite's key in the favorites index: its catalog and line together, so no two catalogs ever share one. A
 * themed word's key ('vocab:<word id>') names its notebook favorite (services/vocabFavorites.ts).
 */
export const catalogFavoriteKey = (kind: CatalogKind, catalogSentenceId: string): string =>
  `${kind}:${catalogSentenceId}`;

/** A favorite's item id: RedNote's shipped one for its lines, the general one behind a prefix of its own for the rest. */
export function catalogFavoriteItemId(kind: CatalogFavoriteKind, catalogSentenceId: string): string {
  return kind === 'rednote'
    ? redNoteFavoriteItemId(catalogSentenceId)
    : `catalog-favorite:${kind}:${catalogSentenceId}`;
}

/** A new favorite of a catalog line, before its first review. */
export function createCatalogFavoriteItem(
  draft: CatalogFavoriteDraft,
  savedAt: number = Date.now(),
): StoredItem {
  if (draft.kind === 'rednote') {
    // The shipped RedNote shape, field for field: favorites saved before this generalization and ones saved
    // after it are the same item.
    return createRedNoteFavoriteItem({
      catalogSentenceId: draft.catalogSentenceId,
      text: draft.text,
      focus: draft.focus,
      sourceSense: draft.sourceSense,
      analysis: draft.analysis as RedNoteFavoriteDraft['analysis'],
      imageUrl: draft.imageUrl as string,
      ...(draft.audioUrl ? { audioUrl: draft.audioUrl } : {}),
      ...(draft.analysisRev ? { analysisRev: draft.analysisRev } : {}),
    }, savedAt);
  }
  const id = catalogFavoriteItemId(draft.kind, draft.catalogSentenceId);
  const data: SentenceData = {
    id,
    text: draft.text,
    sourceWord: draft.focus,
    sourceSense: draft.sourceSense,
    catalogFavoriteOf: draft.catalogSentenceId,
    catalogFavoriteKind: draft.kind,
    ...(draft.analysis ? { analysis: draft.analysis } : {}),
    ...(draft.imageUrl ? { imageUrl: draft.imageUrl } : {}),
  };
  return {
    type: 'sentence',
    data,
    savedAt,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

/** The draft of a Real Life line, for the favorite button on its collection's list. */
export function realLifeFavoriteDraft(sentence: RealLifeSentence): CatalogFavoriteDraft {
  return {
    kind: 'real-life',
    catalogSentenceId: sentence.id,
    text: sentence.markedText,
    focus: sentence.focus,
    sourceSense: `${sentence.collectionTitle} · ${sentence.sectionTitle}`,
  };
}

/** The draft of an essay sentence, for the favorite button in its lesson. */
export function essayFavoriteDraft(sentence: EssaySentence): CatalogFavoriteDraft {
  return {
    kind: 'essay',
    catalogSentenceId: sentence.id,
    text: sentence.markedText,
    focus: sentence.focus,
    sourceSense: `${sentence.essayTitle} — ${sentence.author}`,
  };
}

/** The draft of a RedNote line, for the favorite button on its episode's list (the shipped builder, kind attached). */
export function redNoteCatalogFavoriteDraft(sentence: RedNoteSentence): CatalogFavoriteDraft {
  return { kind: 'rednote', ...redNoteFavoriteDraft(sentence) };
}

/**
 * The draft of the catalog line a lesson shows, from its progress record's data (the lesson holds no catalog
 * sentence, only the record). Null for anything that isn't a Real Life, essay or RedNote record. A RedNote
 * record makes a draft only with the analysis and frame a favorite is born with (rednoteFavorites.ts); the
 * other catalogs' records carry neither, and their favorites are born without them, as any saved sentence.
 */
export function catalogFavoriteDraftFromCatalogData(data: SentenceData): CatalogFavoriteDraft | null {
  if (!data.catalogSentenceId) return null;
  if (data.catalogKind === 'rednote') {
    const draft = redNoteFavoriteDraftFromCatalogData(data);
    return draft ? { kind: 'rednote', ...draft } : null;
  }
  if (data.catalogKind === 'real-life') {
    // The record's source line is its section; its collection rides in catalogTitle, as the list's draft says both.
    const sourceSense = data.catalogTitle && data.sourceSense && !data.sourceSense.startsWith(data.catalogTitle)
      ? `${data.catalogTitle} · ${data.sourceSense}`
      : (data.sourceSense ?? data.catalogTitle ?? '');
    return {
      kind: 'real-life',
      catalogSentenceId: data.catalogSentenceId,
      text: data.text,
      focus: data.sourceWord,
      sourceSense,
    };
  }
  if (data.catalogKind === 'essay') {
    return {
      kind: 'essay',
      catalogSentenceId: data.catalogSentenceId,
      text: data.text,
      focus: data.sourceWord,
      sourceSense: data.sourceSense ?? data.catalogTitle ?? '',
    };
  }
  return null;
}

/** Which catalog an item is a favorite of, or null: a live saved sentence tied to a line, not deleted. */
export function catalogFavoriteKindOf(item: StoredItem): CatalogFavoriteKind | null {
  if (item.type !== 'sentence' || item.isDeleted) return null;
  if (isRedNoteFavoriteItem(item)) return 'rednote';
  const data = item.data as SentenceData;
  const kind = data.catalogFavoriteKind;
  if ((kind === 'real-life' || kind === 'essay') &&
      typeof data.catalogFavoriteOf === 'string' && data.catalogFavoriteOf.length > 0) return kind;
  return null;
}

/** Whether an item is a live catalog favorite of any sentence catalog. */
export function isCatalogFavoriteItem(item: StoredItem): boolean {
  return catalogFavoriteKindOf(item) !== null;
}

/** The learner's catalog favorites, by catalogFavoriteKey, out of every sentence item. */
export function indexCatalogFavorites(items: readonly StoredItem[]): ReadonlyMap<string, StoredItem> {
  const index = new Map<string, StoredItem>();
  for (const item of items) {
    const kind = catalogFavoriteKindOf(item);
    if (!kind) continue;
    const data = item.data as SentenceData;
    const catalogSentenceId = kind === 'rednote' ? data.rednoteFavoriteOf : data.catalogFavoriteOf;
    if (typeof catalogSentenceId !== 'string' || !catalogSentenceId) continue;
    const key = catalogFavoriteKey(kind, catalogSentenceId);
    if (!index.has(key)) index.set(key, item);
  }
  return index;
}

/** One catalog's favorites, by the line's catalog id: the index a collection's list reads its bookmarks from. */
export function indexCatalogFavoritesOfKind(
  items: readonly StoredItem[],
  kind: CatalogFavoriteKind,
): ReadonlyMap<string, StoredItem> {
  const index = new Map<string, StoredItem>();
  for (const [key, item] of indexCatalogFavorites(items)) {
    if (!key.startsWith(`${kind}:`)) continue;
    index.set(key.slice(kind.length + 1), item);
  }
  return index;
}
