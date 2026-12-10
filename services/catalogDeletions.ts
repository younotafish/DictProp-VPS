import type { SentenceData, StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import { catalogProgressItemId, catalogProgressKind, type CatalogKind } from './catalogProgressIdentity';

// The learner's own deletions from a read-only catalog (RedNote Scenes' episodes and lines, the themed
// Vocabulary's themes and words): what they do not want to study, hidden from their index, their lists and
// their Study runs without touching the shipped catalog. A deletion is user state, so it rides the records
// that already sync:
//
// - a deleted line is its progress record carrying data.catalogDeleted;
// - a deleted collection is a tombstone record of the same kind, keyed by the collection's own id, whose
//   catalogSentenceId names the collection rather than a line. The standing rules already keep any catalog
//   record out of the learner's own sentences and out of Today's loop.
//
// Undo is the shell's generic before-image restore (useLibraryActions' commitItemChanges), so this module
// only derives the hidden sets and plans the writes. Favorites saved from a line (the learner's own sentences
// and cards) are never part of a deletion.

/** The hidden sets a library's items carry for one catalog: whole collections, and single lines in kept ones. */
export interface CatalogDeletions {
  collections: ReadonlySet<string>;
  lines: ReadonlySet<string>;
}

export const NO_CATALOG_DELETIONS: CatalogDeletions = { collections: new Set(), lines: new Set() };

/** Whether an item is a deletion marker of `kind`: a collection's tombstone, or a line's record carrying the flag. */
export function isCatalogDeletionRecord(item: StoredItem, kind: CatalogKind): boolean {
  const data = item.data as SentenceData;
  if (item.isDeleted || data.catalogDeleted !== true) return false;
  return catalogProgressKind(item) === kind && !!data.catalogSentenceId;
}

/** Reads one catalog's hidden sets out of a library's items; deleted records (an undone deletion's trace) hide nothing. */
export function indexCatalogDeletions(items: readonly StoredItem[], kind: CatalogKind): CatalogDeletions {
  let found: { collections: Set<string>; lines: Set<string> } | undefined;
  for (const item of items) {
    if (!isCatalogDeletionRecord(item, kind)) continue;
    const data = item.data as SentenceData;
    const lineId = data.catalogSentenceId as string;
    found ??= { collections: new Set(), lines: new Set() };
    // A tombstone names its collection as both its line and its collection; a line's record names a line
    // inside a different collection.
    if (lineId === data.catalogCollectionId) found.collections.add(lineId);
    else found.lines.add(lineId);
  }
  return found ?? NO_CATALOG_DELETIONS;
}

/** The tombstone that hides a collection: a record of `kind` keyed by the collection, flagged as a deletion. */
export function createCatalogCollectionTombstone(kind: CatalogKind, collectionId: string, now: number = Date.now()): StoredItem {
  const id = catalogProgressItemId(kind, collectionId);
  return {
    type: 'sentence',
    data: {
      id,
      // The server refuses a sentence item without text (server/src/validation.ts), so the tombstone names
      // its collection there; nothing shows it, since no screen lists a catalog record as a sentence.
      text: collectionId,
      sourceWord: collectionId,
      catalogKind: kind,
      catalogSentenceId: collectionId,
      catalogCollectionId: collectionId,
      catalogDeleted: true,
    },
    savedAt: now,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

/**
 * The catalog as the learner sees it: deleted collections gone, deleted lines cut from their collections.
 * `linesOf` and `withLines` read and replace a collection's lines (RedNote's `sentences`, Vocabulary's
 * `words`). A collection with nothing hidden keeps its identity, so renders and caches keyed on it see no
 * change; the catalog itself is never mutated.
 */
export function visibleCatalogCollections<C extends { id: string }, L extends { id: string }>(
  collections: readonly C[],
  deletions: CatalogDeletions,
  linesOf: (collection: C) => readonly L[],
  withLines: (collection: C, lines: L[]) => C,
): C[] {
  if (deletions.collections.size === 0 && deletions.lines.size === 0) return collections as C[];
  const visible: C[] = [];
  for (const collection of collections) {
    if (deletions.collections.has(collection.id)) continue;
    const lines = linesOf(collection);
    if (!lines.some(line => deletions.lines.has(line.id))) {
      visible.push(collection);
      continue;
    }
    visible.push(withLines(collection, lines.filter(line => !deletions.lines.has(line.id))));
  }
  return visible;
}

/** A deletion plan for the shell's generic commit: the records to write, and the favorites to delete with them. */
export interface CatalogDeletionPlan {
  upserts: StoredItem[];
  deleteIds: string[];
}

/**
 * Plans deleting one line: its progress record — the learner's own if they have one (a deleted one
 * resurrected), else `createRecord()`'s fresh one — comes back flagged.
 */
export function planCatalogLineDeletion(
  items: readonly StoredItem[],
  kind: CatalogKind,
  lineId: string,
  createRecord: () => StoredItem,
  now: number = Date.now(),
): CatalogDeletionPlan {
  const recordId = catalogProgressItemId(kind, lineId);
  const existing = items.find(item => item.data.id === recordId && item.type === 'sentence');
  const record: StoredItem = existing
    ? { ...existing, isDeleted: false, updatedAt: now, data: { ...(existing.data as SentenceData), catalogDeleted: true } }
    : (() => {
      const fresh = createRecord();
      return { ...fresh, data: { ...(fresh.data as SentenceData), catalogDeleted: true } };
    })();
  return { upserts: [record], deleteIds: [] };
}

/**
 * Plans deleting a whole collection: the tombstone that hides it. The lines' own progress
 * records are left alone — hidden with their collection, and back with it if the deletion is undone.
 */
export function planCatalogCollectionDeletion(
  items: readonly StoredItem[],
  kind: CatalogKind,
  collectionId: string,
  now: number = Date.now(),
): CatalogDeletionPlan {
  // A tombstone the learner had before (an undone deletion's, now deleted) comes back to life rather than
  // being replaced by a fresh one, so it keeps its server revision: a fresh one would lose to that copy
  // coming back in a pull, and the deletion would never land.
  const fresh = createCatalogCollectionTombstone(kind, collectionId, now);
  const existing = items.find(item => item.data.id === fresh.data.id);
  const tombstone: StoredItem = existing
    ? { ...existing, type: 'sentence', isDeleted: false, updatedAt: now, data: fresh.data }
    : { ...fresh, updatedAt: now };
  return { upserts: [tombstone], deleteIds: [] };
}

/**
 * The repair a record written by an earlier build needs before the server will take it, or null when it
 * needs none. Two such shapes exist, both refused by the server and so stuck on the device that wrote them:
 *
 * - a collection tombstone saved with empty text (RedNote's first episode deletions);
 * - a line's deletion written from the lesson with its source word card's shape: a catalog record's id and
 *   sentence data under type 'vocab'. It becomes the sentence record it was meant to be, still deleted; the
 *   card's schedule it carried is not the line's, so it gets a fresh one.
 */
export function repairCatalogRecord(item: StoredItem): StoredItem | null {
  if (item.isDeleted) return null;
  const data = item.data as SentenceData;
  if (data.catalogDeleted !== true || !data.catalogKind || !data.catalogSentenceId || !data.catalogCollectionId) return null;
  if (item.type !== 'sentence') {
    // The word card's server revision and sync hash go too: they are the card's, and the server would judge
    // the repaired copy stale against the line's own, later record and keep that one, losing the deletion.
    const { serverRevision: _revision, lastSyncedHash: _hash, ...rest } = item;
    void _revision; void _hash;
    const repaired: StoredItem = { ...rest, type: 'sentence', srs: SRSAlgorithm.createNew(data.id, 'sentence') };
    return catalogProgressKind(repaired) ? repaired : null;
  }
  if (catalogProgressKind(item) && data.catalogSentenceId === data.catalogCollectionId && !data.text) {
    return { ...item, data: { ...data, text: data.catalogCollectionId, sourceWord: data.sourceWord || data.catalogCollectionId } };
  }
  return null;
}
