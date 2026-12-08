import React, { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from 'react';
import { isSentenceItem, type ReviewRating, type SentenceData, type SRSData, type StoredItem } from '../types';
import { SRSAlgorithm } from '../services/srsAlgorithm';
import type { SentenceRunOptions } from '../hooks/useDetailView';
import { MessageSquareQuote, Check, Trash2, Search, X } from 'lucide-react';
import { HighlightedSentence } from '../components/HighlightedSentence';
import { activateOnEnterOrSpace } from '../components/activateOnKey';
import { isImeKey } from '../components/keyboardTarget';
import { barColorFor } from '../components/mastery';
import {
  orderSentencesForReview,
  type SentenceReviewFilter,
} from '../services/sentenceOrdering';
import { needsReview, REVIEW_FILTER_LABELS, summarizeReviewStates } from '../services/sentenceReviewState';
import { acceptListReview } from '../services/actionGuards';
import { Virtuoso } from 'react-virtuoso';
import { useLatest } from '../hooks/useStableValue';
import { useListClock } from '../hooks/useNow';
import { useSentenceSearch } from '../hooks/useSentenceSearch';
import { onTabReselect } from '../services/navReselect';
import { requestLookup } from '../services/searchRequests';
import { formatDueLabel } from './reading/dueLabel';

const sentenceKey = (_index: number, item: StoredItem) => item.data.id;

/** A library item known to be a sentence, as isSentenceItem narrows it. */
type SentenceItem = StoredItem & { type: 'sentence'; data: SentenceData };
const listComponents = { Footer: () => <div className="h-[calc(5rem+env(safe-area-inset-bottom))]" /> };

/** What a row not to review says beside its word: when it comes due ('tomorrow', 'in 3d'). */
export function restingLabelFor(srs: SRSData | undefined, now: number): string | undefined {
  return srs?.nextReview ? formatDueLabel(srs.nextReview, now) : undefined;
}

interface SentenceRowProps {
  item: SentenceItem;
  /** Never reviewed, or due again (needsReview): the orange row with Reviewed, one of the header's 'to review'. */
  toReview: boolean;
  /** When a sentence not to review comes due (restingLabelFor), read from the same clock as toReview. */
  restingLabel?: string;
  confirmingDelete: boolean;
  onOpen: (item: StoredItem) => void;
  /** Reviewed: records a review of the sentence. The list guards it, so one press reviews one row. */
  onUpdateSRS: (itemId: string) => Promise<boolean>;
  onDelete: (itemId: string) => void;
  onConfirmDelete: (itemId: string | null) => void;
  onSearch: (term: string) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/** A saved sentence in the list. Rows re-render only when their own sentence or state changes, not for
 *  every keystroke in the search box or every change elsewhere in the library. */
export const SentenceRow = React.memo(function SentenceRow({
  item,
  toReview,
  restingLabel,
  confirmingDelete,
  onOpen,
  onUpdateSRS,
  onDelete,
  onConfirmDelete,
  onSearch,
  findSaved,
  onOpenCard,
}: SentenceRowProps) {
  const d = item.data;
  const mastery = item.srs ? SRSAlgorithm.getMasteryLevel(item.srs) : null;
  const barColor = barColorFor((item.srs?.totalReviews ?? 0) > 0 ? mastery?.percentage : null);

  return (
    <div className="px-3 pt-2 w-full max-w-screen-md xl:max-w-4xl 2xl:max-w-5xl mx-auto">
      <div
        onClick={() => onOpen(item)}
        role="button"
        tabIndex={0}
        onKeyDown={activateOnEnterOrSpace(() => onOpen(item))}
        title="Open card to study this sentence"
        className={`relative rounded-xl border p-3 transition-colors cursor-pointer hover:border-indigo-300 hover:shadow-sm ${toReview ? 'border-orange-200 bg-orange-50/30' : 'border-slate-100 bg-white'}`}
      >
        <div className={`absolute left-0 top-3 bottom-3 w-1 rounded-full ${barColor}`} />
        <div className="pl-3 flex gap-3">
          {/* A catalog favorite carries its line's picture where its catalog has one (a RedNote frame): the
              row shows it, as the catalog's list does. Its imageUrl is the app's own path, never an attached
              picture's marker, so a plain img. */}
          {(d.rednoteFavoriteOf || d.catalogFavoriteOf) && d.imageUrl && (
            <img
              src={d.imageUrl}
              alt=""
              loading="lazy"
              className="h-24 w-[3.375rem] shrink-0 rounded-lg object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
          <p className="text-sm xl:text-base text-slate-700 leading-relaxed mb-2">
            <HighlightedSentence
              text={d.text}
              itemWord={d.sourceWord}
              onSearchWord={onSearch}
              findSaved={findSaved}
              onOpenCard={onOpenCard}
              studiedItemInteractive={false}
            />
          </p>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {d.sourceWord ? (
                <span className="text-xs text-indigo-500 font-medium">{d.sourceWord}</span>
              ) : (
                <span className="text-xs text-violet-400 font-medium">Saved sentence</span>
              )}
              {d.rednoteFavoriteOf && (
                <span className="shrink-0 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">RedNote</span>
              )}
              {d.catalogFavoriteKind === 'real-life' && (
                <span className="shrink-0 rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-600">Real Life</span>
              )}
              {d.catalogFavoriteKind === 'essay' && (
                <span className="shrink-0 rounded-full bg-violet-50 px-1.5 py-0.5 text-[10px] font-bold text-violet-600">Essay</span>
              )}
              {d.sourceSense && (
                <span className="text-xs text-slate-400">{d.sourceSense}</span>
              )}
              {restingLabel && (
                <span className="text-xs text-slate-400">{restingLabel}</span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {toReview && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    // A double click's second click is no second review (the list's 0.5 s guard catches a double tap's).
                    if (e.detail > 1) return;
                    void onUpdateSRS(d.id);
                  }}
                  className="flex items-center gap-1 min-h-8 text-xs font-medium text-emerald-600 bg-emerald-50 hover:bg-emerald-100 px-2.5 rounded-lg transition-colors"
                  title="Mark as reviewed"
                >
                  <Check size={12} />
                  Reviewed
                </button>
              )}
              {confirmingDelete ? (
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); onDelete(d.id); onConfirmDelete(null); }}
                    className="min-h-8 text-xs text-red-600 bg-red-50 hover:bg-red-100 px-2.5 rounded-lg transition-colors"
                  >
                    Delete
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); onConfirmDelete(null); }}
                    className="min-h-8 text-xs text-slate-500 bg-slate-50 hover:bg-slate-100 px-2.5 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  onClick={(e) => { e.stopPropagation(); onConfirmDelete(d.id); }}
                  className="w-8 h-8 flex items-center justify-center text-slate-300 hover:text-red-400 rounded-lg transition-colors"
                  title="Delete sentence"
                  aria-label="Delete sentence"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  );
});

interface SentencesViewProps {
  items: StoredItem[];
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  onDelete: (itemId: string) => void;
  onSearch: (term: string) => void;
  onScroll: (e: React.UIEvent<HTMLElement>) => void;
  /** Open a sentence's source card in DetailView. Receives the on-screen sorted order + clicked index. */
  onOpenSentence: (ordered: StoredItem[], index: number, options?: SentenceRunOptions) => void;
  /** Saved words in a sentence: look up the saved item for a term, and open its card popup. */
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

export const SentencesView: React.FC<SentencesViewProps> = ({
  items,
  onUpdateSRS,
  onDelete,
  onSearch,
  onScroll,
  onOpenSentence,
  findSaved,
  onOpenCard,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeItems = useMemo(() => items.filter(s => !s.isArchived), [items]);

  const [filter, setFilter] = useState<SentenceReviewFilter>('all');

  // Fuzzy search: narrows the list live as you type; Enter looks the typed text up as the search sheet does, a sentence
  // scanned for its expressions. A query nothing matches literally waits for the fuzzy matches, which come once typing
  // pauses: pending until then. A trailing space changes neither the search nor the clock.
  const [searchQuery, setSearchQuery] = useState('');
  const deferredQuery = useDeferredValue(searchQuery);
  const settledQuery = deferredQuery.trim();
  // Over the sentences the list shows: an archived one that matched literally would keep the typo-tolerant matches
  // from running, and then be left out, leaving "No sentences match".
  const search = useSentenceSearch(activeItems, settledQuery);

  // A tap on this tab while it shows, with the list already at its top, puts the caret in the search box. The focus
  // runs inside the tap, so a phone's keyboard opens. (The tab bar scrolls the list to its top on the tap before.)
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => onTabReselect('sentences', action => {
    if (action === 'focus-search') searchInputRef.current?.focus();
  }), []);

  // The counts, the order and the rows' state count from this time, taken again when the filter or the settled
  // search changes and when a sentence opens over the list, not when the library changes.
  const listView = useMemo(() => ({ filter, query: settledQuery }), [filter, settledQuery]);
  const { now, noteOpened } = useListClock(listView);

  // How many active sentences are in each review state (unreviewed, due, memorized), for the chips and header.
  const counts = useMemo(() => summarizeReviewStates(activeItems.map(item => item.srs), now), [activeItems, now]);

  // Weakest first; among equally strong sentences, the newest saved first. Listening doesn't move a sentence.
  const sorted = useMemo(() => {
    if (!settledQuery) return orderSentencesForReview(activeItems, filter, now);
    // A search overrides the review-state chips so a match surfaces regardless of the active tab, and
    // keeps the search's order, so sentences with the typed word as a whole word come first.
    return search.results;
  }, [activeItems, filter, now, settledQuery, search.results]);

  // One Reviewed per press across the list: a reviewed row moves away, and the row taking its place mustn't take a
  // second tap meant for the first (one within 0.5 s of the last review is ignored).
  const lastListReviewAt = useRef(-Infinity);
  const reviewFromList = useCallback((itemId: string) => (
    acceptListReview(lastListReviewAt, Date.now()) ? onUpdateSRS(itemId) : Promise.resolve(false)
  ), [onUpdateSRS]);

  // Rows open the sentence in the order on screen, read when tapped, so the row callbacks stay the same
  // while the list changes.
  const latest = useLatest({ sorted, onOpenSentence });
  const openSentence = useCallback((item: StoredItem) => {
    const { sorted, onOpenSentence } = latest.current;
    onOpenSentence(sorted, sorted.indexOf(item), { studySource: 'sentences' });
    noteOpened();
  }, [latest, noteOpened]);

  const renderSentence = useCallback((_index: number, item: StoredItem) => {
    if (!isSentenceItem(item)) return null;
    // The header's rule: a sentence never reviewed is to review whatever its schedule says, even one saved after the
    // list took its time, or on a device whose clock runs ahead.
    const toReview = needsReview(item.srs, now);
    return (
      <SentenceRow
        item={item}
        toReview={toReview}
        restingLabel={toReview ? undefined : restingLabelFor(item.srs, now)}
        confirmingDelete={confirmDeleteId === item.data.id}
        onOpen={openSentence}
        onUpdateSRS={reviewFromList}
        onDelete={onDelete}
        onConfirmDelete={setConfirmDeleteId}
        onSearch={onSearch}
        findSaved={findSaved}
        onOpenCard={onOpenCard}
      />
    );
  }, [now, confirmDeleteId, openSentence, reviewFromList, onDelete, onSearch, findSaved, onOpenCard]);

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="z-10 shrink-0 bg-white border-b border-slate-100 px-4 py-3">
        <div className="max-w-screen-md xl:max-w-4xl 2xl:max-w-5xl mx-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquareQuote size={18} className="text-indigo-500" />
              <h2 className="font-bold text-slate-800">Sentences</h2>
              <span className="text-xs text-slate-400">{activeItems.length} saved</span>
            </div>
            {counts.toReview > 0 && (
              <span className="text-xs font-semibold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full">
                {counts.toReview} to review
              </span>
            )}
          </div>
          {/* Fuzzy search over saved sentences — narrows the list live; Enter runs a real AI search. */}
          <div className="relative mt-2">
            <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                // Mid-composition, Enter (picking a pinyin candidate) and Escape belong to the input method.
                if (isImeKey(e.nativeEvent)) return;
                if (e.key === 'Enter' && searchQuery.trim()) {
                  e.preventDefault();
                  requestLookup({ query: searchQuery.trim(), source: 'text' });
                }
                if (e.key === 'Escape') setSearchQuery('');
              }}
              placeholder="Search saved sentences…"
              aria-label="Search saved sentences"
              className="w-full pl-8 pr-9 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-300 outline-none text-slate-700 placeholder:text-slate-400 transition-colors"
              autoComplete="off"
              autoCapitalize="off"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                title="Clear search"
                aria-label="Clear search"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-slate-600"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Review-state filters — default 'all' (current status) */}
          <div className="flex items-center gap-1.5 mt-2 overflow-x-auto no-scrollbar">
            {([
              ['all', counts.total],
              ['unreviewed', counts.unreviewed],
              ['due', counts.due],
              ['memorized', counts.memorized],
            ] as [SentenceReviewFilter, number][]).map(([key, count]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                title={
                  key === 'unreviewed' ? 'Never reviewed yet'
                  : key === 'due' ? 'Reviewed before and due again now'
                  : key === 'memorized' ? 'Reviewed — not due right now'
                  : 'All sentences'
                }
                className={`shrink-0 inline-flex items-center min-h-8 px-3 rounded-full text-xs font-semibold transition-colors ${
                  filter === key ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {REVIEW_FILTER_LABELS[key]}
                {count > 0 && (
                  <span className={`ml-1 ${filter === key ? 'text-indigo-100' : 'text-slate-400'}`}>{count}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* While the fuzzy matches are pending, neither the list nor 'No sentences match'. */}
      {sorted.length === 0 && !search.pending && (
        <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
          <MessageSquareQuote size={48} className="text-slate-200 mb-4" />
          {settledQuery ? (
            <>
              <p className="text-slate-400 text-sm">No sentences match “{settledQuery}”</p>
              <p className="text-slate-300 text-xs mt-1">Press Enter to look it up with AI instead</p>
            </>
          ) : activeItems.length === 0 ? (
            <>
              <p className="text-slate-400 text-sm">No saved sentences yet</p>
              <p className="text-slate-300 text-xs mt-1">
                Type a sentence in the search box and tap the bookmark to save it, or bookmark example sentences from vocabulary cards
              </p>
            </>
          ) : (
            <p className="text-slate-400 text-sm">No {REVIEW_FILTER_LABELS[filter].toLowerCase()} sentences</p>
          )}
        </div>
      )}

      {sorted.length > 0 && <Virtuoso
        className="flex-1 min-h-0"
        data={sorted}
        overscan={400}
        onScroll={onScroll}
        components={listComponents}
        computeItemKey={sentenceKey}
        itemContent={renderSentence}
      />}
    </div>
  );
};
