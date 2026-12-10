import type { SentenceData, StoredItem } from '../types';
import type { CatalogKind } from './catalogProgressIdentity';
import type { CatalogProgressIndex } from './catalogProgress';
import { sentenceReviewState } from './sentenceOrdering';

/**
 * Where the learner left off in a catalog (RedNote Scenes and the themed Vocabulary): which collection
 * they were in last, and which of its lines they last saw. Two sources, merged:
 *
 * - Reviews, which already sync: every line's progress record carries srs.lastReviewDate, so the collection
 *   and line reviewed most recently are known on every device, with nothing new stored.
 * - Visits, which are this device's own: opening a collection, and every line a lesson or a word card shows,
 *   is noted here in localStorage. A visit is what reviews cannot say — a line looked at and left unrated, an
 *   episode opened and only browsed. It is small (one entry per collection) and never synced: losing it only
 *   loses the "you were here" hint, never progress.
 *
 * Only the catalog tabs' lazily loaded screens import this module, never the shell; the card view reaches it
 * through an event (CATALOG_LINE_SHOWN_EVENT).
 */

/**
 * One collection's visit on this device: when it was last opened or one of its lines shown (which orders the
 * collections for Continue), and the last line shown with when it was shown (which competes with reviews for
 * the collection's place — only a line shown, never a bare opening, is evidence of where the learner got to).
 */
export interface CollectionVisit {
  at: number;
  /** The catalog id of the last line shown ('<collection id>:<line>'), or null when it was only opened. */
  lineId: string | null;
  /** When that line was shown; absent in visits stored before it was kept, which then read `at`. */
  lineAt?: number;
}

/** A catalog's visits on this device, by collection id. */
export type CatalogVisits = Readonly<Record<string, CollectionVisit>>;

const STORAGE_PREFIX = 'catalog_place_v1:';
const EMPTY: CatalogVisits = Object.freeze({});
const cache = new Map<CatalogKind, CatalogVisits>();
const listeners = new Set<() => void>();
let version = 0;

const storage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

const isVisit = (value: unknown): value is CollectionVisit => {
  if (!value || typeof value !== 'object') return false;
  const { at, lineId, lineAt } = value as Partial<CollectionVisit>;
  return typeof at === 'number' && Number.isFinite(at) && (lineId === null || typeof lineId === 'string') &&
    (lineAt === undefined || (typeof lineAt === 'number' && Number.isFinite(lineAt)));
};

/** Reads a catalog's visits; anything malformed in storage reads as no visit. */
export function readCatalogVisits(kind: CatalogKind): CatalogVisits {
  const cached = cache.get(kind);
  if (cached) return cached;
  let visits: CatalogVisits = EMPTY;
  try {
    const raw = storage()?.getItem(`${STORAGE_PREFIX}${kind}`);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      const valid: Record<string, CollectionVisit> = {};
      for (const [id, visit] of Object.entries(parsed as Record<string, unknown>)) {
        if (isVisit(visit)) valid[id] = { at: visit.at, lineId: visit.lineId, ...(visit.lineAt !== undefined ? { lineAt: visit.lineAt } : {}) };
      }
      visits = valid;
    }
  } catch {
    visits = EMPTY;
  }
  cache.set(kind, visits);
  return visits;
}

function writeVisit(kind: CatalogKind, collectionId: string, visit: CollectionVisit): void {
  const current = readCatalogVisits(kind);
  const previous = current[collectionId];
  if (previous && previous.at === visit.at && previous.lineId === visit.lineId && previous.lineAt === visit.lineAt) return;
  const next = { ...current, [collectionId]: visit };
  cache.set(kind, next);
  version += 1;
  try {
    storage()?.setItem(`${STORAGE_PREFIX}${kind}`, JSON.stringify(next));
  } catch {
    // A full or blocked storage keeps the visit for this session only.
  }
  for (const listener of listeners) listener();
}

/** The learner opened a collection's list. Its last line shown stays what it was. */
export function noteCollectionOpened(kind: CatalogKind, collectionId: string, now: number = Date.now()): void {
  endCrossCollectionRun(kind);
  const previous = readCatalogVisits(kind)[collectionId];
  writeVisit(kind, collectionId, {
    at: now,
    lineId: previous?.lineId ?? null,
    ...(previous?.lineId ? { lineAt: previous.lineAt ?? previous.at } : {}),
  });
}

/** A line of a collection was shown (a lesson's sentence, a word card). */
export function noteCatalogLineShown(
  kind: CatalogKind,
  collectionId: string,
  lineId: string,
  now: number = Date.now(),
): void {
  if (crossRuns.has(kind)) return;
  writeVisit(kind, collectionId, { at: now, lineId, lineAt: now });
}

/** Where Continue stood when a run across collections began: the collection and the line it was on. */
export interface ContinuePin {
  collectionId: string;
  lineId: string | null;
  at: number;
}

const crossRuns = new Map<CatalogKind, ContinuePin | null>();

/**
 * A run across collections (RedNote's "review every due line") begins. Its lines aren't visits, and its
 * reviews mustn't move Continue to whichever episode its last line came from either, so Continue is pinned
 * where it stood (`pin`, or nowhere) until the learner opens a collection or resumes one.
 */
export function beginCrossCollectionRun(kind: CatalogKind, pin: ContinuePin | null): void {
  crossRuns.set(kind, pin);
  version += 1;
  for (const listener of listeners) listener();
}

/** Ends a run across collections, if one was on: lines count as visits again and Continue follows them. */
export function endCrossCollectionRun(kind: CatalogKind): void {
  if (!crossRuns.has(kind)) return;
  crossRuns.delete(kind);
  version += 1;
  for (const listener of listeners) listener();
}

/** The pin a run across collections set, while it lasts; undefined when no such run is on. */
export const continuePin = (kind: CatalogKind): ContinuePin | null | undefined => crossRuns.get(kind);

/**
 * The card view shows `item`: when it is a catalog line's progress record, its collection's visit moves to it.
 * Anything else (the learner's own sentence, a favorite, a preview) is not a catalog line and is ignored.
 */
export function noteCatalogItemShown(item: StoredItem, now: number = Date.now()): void {
  if (item.type !== 'sentence') return;
  const data = item.data as SentenceData;
  const kind = data.catalogKind;
  if (!kind || !data.catalogCollectionId || !data.catalogSentenceId || data.catalogDeleted) return;
  if (kind !== 'rednote' && kind !== 'vocab') return;
  noteCatalogLineShown(kind, data.catalogCollectionId, data.catalogSentenceId, now);
}

/**
 * The event the card view dispatches for each sentence it shows (views/detail/SentenceReviewView), its detail
 * the item. The card view dispatches rather than importing this module, which rides with the catalog tabs:
 * a module both import would be split into a chunk of its own, over the core-graph budget. A catalog line's
 * lesson only opens from its catalog's tab, so this module has always loaded by then.
 */
export const CATALOG_LINE_SHOWN_EVENT = 'dictprop:catalog-line-shown';

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener(CATALOG_LINE_SHOWN_EVENT, event => {
    const item = (event as CustomEvent<unknown>).detail;
    if (item && typeof item === 'object' && 'data' in item && 'type' in item) noteCatalogItemShown(item as StoredItem);
  });
}

/** Subscribes to visit changes (useSyncExternalStore's shape); the snapshot is `catalogVisitsVersion`. */
export function subscribeCatalogVisits(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const catalogVisitsVersion = (): number => version;

/** Forgets every cached read, so the next read goes to storage again (tests). */
export function resetCatalogVisitsCache(): void {
  cache.clear();
  version += 1;
}

// ── Derived: where to pick up ────────────────────────────────────────────────────────────────────────────────

/** A collection as these rules see it: its id and its lines, in catalog order. */
export interface PlaceCollection<T extends { id: string }> {
  id: string;
  lines: readonly T[];
}

/** Where a collection was last active: the later of this device's visit and its newest review anywhere. */
export interface CollectionActivity<T> {
  at: number;
  /** The line that activity was on, when known and still in the collection. */
  line: T | null;
}

export function collectionActivity<T extends { id: string }>(
  collection: PlaceCollection<T>,
  visit: CollectionVisit | undefined,
  progressIndex: CatalogProgressIndex,
): CollectionActivity<T> | null {
  let reviewedAt = 0;
  let reviewedLine: T | null = null;
  for (const line of collection.lines) {
    const srs = progressIndex.get(line.id)?.srs;
    if (!srs || (srs.totalReviews ?? 0) === 0) continue;
    const at = srs.lastReviewDate ?? 0;
    if (at > reviewedAt) {
      reviewedAt = at;
      reviewedLine = line;
    }
  }
  const visitAt = visit?.at ?? 0;
  if (visitAt === 0 && reviewedAt === 0) return null;
  // The place is the later of the last line shown here and the last review anywhere; opening the list alone
  // moves neither, so a review made on another device after this one last showed a line still wins.
  const visitedLine = visit?.lineId ? collection.lines.find(line => line.id === visit.lineId) ?? null : null;
  const lineAt = visit?.lineAt ?? visit?.at ?? 0;
  const line = visitedLine && lineAt >= reviewedAt ? visitedLine : reviewedLine ?? visitedLine;
  return { at: Math.max(visitAt, reviewedAt), line };
}

/**
 * Where to pick a collection up: the first line, from the one last active onward, that still needs review
 * (never reviewed, or due again), wrapping round to the start; or, with nothing left to review, the line last
 * active. A collection never touched starts at its first line. Null only for an empty collection.
 */
export function resumeLine<T extends { id: string }>(
  collection: PlaceCollection<T>,
  activity: CollectionActivity<T> | null,
  progressIndex: CatalogProgressIndex,
  now: number,
): { line: T; index: number } | null {
  const { lines } = collection;
  if (lines.length === 0) return null;
  const startIndex = activity?.line ? Math.max(0, lines.indexOf(activity.line)) : 0;
  for (let step = 0; step < lines.length; step += 1) {
    const index = (startIndex + step) % lines.length;
    if (sentenceReviewState(progressIndex.get(lines[index].id)?.srs, now) !== 'memorized') {
      return { line: lines[index], index };
    }
  }
  return { line: lines[startIndex], index: startIndex };
}

/**
 * How a collection stands for its tile: untouched, opened but unreviewed, partly reviewed, every line reviewed
 * but some due again, or every line reviewed and none due.
 */
export type CollectionStanding = 'new' | 'viewed' | 'started' | 'due' | 'done';

export function collectionStanding(
  summary: { total: number; reviewed: number; due: number },
  visited: boolean,
): CollectionStanding {
  if (summary.total > 0 && summary.reviewed >= summary.total) return summary.due > 0 ? 'due' : 'done';
  if (summary.reviewed > 0) return 'started';
  return visited ? 'viewed' : 'new';
}

/** The collection active most recently, with its activity; null when none was ever opened or reviewed. */
export function lastActiveCollection<C extends PlaceCollection<{ id: string }>>(
  collections: readonly C[],
  visits: CatalogVisits,
  progressIndex: CatalogProgressIndex,
): { collection: C; activity: CollectionActivity<C['lines'][number]> } | null {
  let best: { collection: C; activity: CollectionActivity<C['lines'][number]> } | null = null;
  for (const collection of collections) {
    const activity = collectionActivity<C['lines'][number]>(collection, visits[collection.id], progressIndex);
    if (activity && (!best || activity.at > best.activity.at)) best = { collection, activity };
  }
  return best;
}
