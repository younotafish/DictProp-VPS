import type { SentenceData, StoredItem } from '../types';
import { SRSAlgorithm } from './srsAlgorithm';
import { catalogProgressItemId, catalogProgressKind } from './catalogProgressIdentity';
import { createRedNoteProgressItem } from './rednoteProgress';
import { indexRedNoteFavorites } from './rednoteFavorites';
import type { RedNoteCollection, RedNoteSentence } from './rednoteCatalog';

// The learner's own deletions of RedNote scenes: episodes and lines they do not want to study, hidden from
// their index, their episode screens and their study queue without touching the shipped catalog. A deletion
// is user state, so it rides the records that already sync: a deleted line is its progress record carrying
// data.catalogDeleted; a deleted episode is a tombstone record of the same kind, keyed by the episode's own
// id, whose catalogSentenceId names the episode rather than a line — the standing rules already keep such a
// record out of the learner's own sentences and out of the Today loop. Undo is the shell's generic
// before-image restore (hooks/useLibraryActions' commitItemChanges), so this module only derives the hidden
// sets and plans the writes; it loads with the RedNote tab, never with the shell.

/** The hidden sets a library's items carry: whole episodes, and single lines inside episodes kept. */
export interface RedNoteDeletions {
  collections: ReadonlySet<string>;
  sentences: ReadonlySet<string>;
}

const EMPTY_DELETIONS: RedNoteDeletions = { collections: new Set(), sentences: new Set() };

/** Whether an item is a RedNote deletion marker: a tombstone, or a line's record carrying the flag. */
export function isRedNoteDeletionRecord(item: StoredItem): boolean {
  const data = item.data as SentenceData;
  if (item.isDeleted || data.catalogDeleted !== true) return false;
  return catalogProgressKind(item) === 'rednote' && !!data.catalogSentenceId;
}

/** Reads the hidden sets out of a library's items; deleted records (an undone deletion's trace) hide nothing. */
export function indexRedNoteDeletions(items: readonly StoredItem[]): RedNoteDeletions {
  let found: { collections: Set<string>; sentences: Set<string> } | undefined;
  for (const item of items) {
    if (!isRedNoteDeletionRecord(item)) continue;
    const data = item.data as SentenceData;
    const sentenceId = data.catalogSentenceId as string;
    found ??= { collections: new Set(), sentences: new Set() };
    // A tombstone names its episode as both its sentence and its collection; a line's record names a line
    // inside a different collection.
    if (sentenceId === data.catalogCollectionId) found.collections.add(sentenceId);
    else found.sentences.add(sentenceId);
  }
  return found ?? EMPTY_DELETIONS;
}

/** The tombstone that hides an episode: a RedNote record keyed by the episode, flagged as a deletion. */
export function createRedNoteCollectionTombstone(collectionId: string, now: number = Date.now()): StoredItem {
  const id = catalogProgressItemId('rednote', collectionId);
  return {
    type: 'sentence',
    data: {
      id,
      text: '',
      sourceWord: '',
      catalogKind: 'rednote',
      catalogSentenceId: collectionId,
      catalogCollectionId: collectionId,
      catalogDeleted: true,
    },
    savedAt: now,
    srs: SRSAlgorithm.createNew(id, 'sentence'),
  };
}

/**
 * The catalog as the learner sees it: deleted episodes gone, deleted lines cut from their episodes. An
 * episode with nothing hidden keeps its identity, so the index's rendering and the study queue's caches see
 * no change; the catalog itself is never mutated.
 */
export function visibleRedNoteCollections(
  collections: readonly RedNoteCollection[],
  deletions: RedNoteDeletions,
): RedNoteCollection[] {
  if (deletions.collections.size === 0 && deletions.sentences.size === 0) return collections as RedNoteCollection[];
  const visible: RedNoteCollection[] = [];
  for (const collection of collections) {
    if (deletions.collections.has(collection.id)) continue;
    if (!collection.sentences.some(sentence => deletions.sentences.has(sentence.id))) {
      visible.push(collection);
      continue;
    }
    visible.push({
      ...collection,
      sentences: collection.sentences.filter(sentence => !deletions.sentences.has(sentence.id)),
    });
  }
  return visible;
}

/** A deletion plan for the shell's generic commit: the records to write, and the favorites to delete with them. */
export interface RedNoteDeletionPlan {
  upserts: StoredItem[];
  deleteIds: string[];
}

/**
 * Plans deleting one line: its progress record — the learner's own if they have one, a fresh one otherwise,
 * a deleted one resurrected — comes back flagged, and the line's favorite, when one is live, is named by id
 * for the commit to delete alongside it.
 */
export function planRedNoteSentenceDeletion(
  items: readonly StoredItem[],
  sentence: RedNoteSentence,
  now: number = Date.now(),
): RedNoteDeletionPlan {
  const recordId = catalogProgressItemId('rednote', sentence.id);
  const existing = items.find(item => item.data.id === recordId);
  let record: StoredItem;
  if (!existing) {
    record = createRedNoteProgressItem(sentence, now);
    (record.data as SentenceData).catalogDeleted = true;
  } else {
    record = {
      ...existing,
      isDeleted: false,
      updatedAt: now,
      data: { ...(existing.data as SentenceData), catalogDeleted: true },
    };
  }
  const favorite = indexRedNoteFavorites(items).get(sentence.id);
  return { upserts: [record], deleteIds: favorite ? [favorite.data.id] : [] };
}

/**
 * Plans deleting a whole episode: the tombstone that hides it, plus every live favorite saved from its
 * lines. The lines' own progress records are left alone — hidden with their episode, and back with it if
 * the deletion is undone.
 */
export function planRedNoteCollectionDeletion(
  items: readonly StoredItem[],
  collection: RedNoteCollection,
  now: number = Date.now(),
): RedNoteDeletionPlan {
  const favorites = indexRedNoteFavorites(items);
  const deleteIds: string[] = [];
  for (const [sentenceId, favorite] of favorites) {
    if (sentenceId.startsWith(`${collection.id}:`)) deleteIds.push(favorite.data.id);
  }
  return { upserts: [createRedNoteCollectionTombstone(collection.id, now)], deleteIds };
}
