import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ExternalLink,
  Play,
  Search,
  X,
} from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import type { ReviewRating, StoredItem } from '../../types';
import { HighlightedSentence } from '../../components/HighlightedSentence';
import { activateOnEnterOrSpace } from '../../components/activateOnKey';
import { SentenceSpeakerButton } from '../../components/SentenceSpeakerButton';
import type { SpeakHandle } from '../../services/neuralTts';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import { acceptListReview } from '../../services/actionGuards';
import type { RealLifeCollection, RealLifeSentence } from '../../services/realLifeCatalog';
import { buildRealLifeStudyItems, createRealLifeProgressItem } from '../../services/realLifeProgress';
import { summarizeCatalogProgress, type CatalogProgressIndex } from '../../services/catalogProgress';
import { catalogProgressItemId } from '../../services/catalogProgressIdentity';
import { buildCatalogQueue, studyButtonLabel } from '../../services/catalogQueue';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { REVIEW_FILTER_LABELS, sentenceReviewState, type SentenceReviewState } from '../../services/sentenceReviewState';
import { useLatest } from '../../hooks/useStableValue';
import { collectionStyle } from './realLifeStyle';
import { filterRealLifeSentences } from './realLifeFilter';
import { createSpeechSlot } from './speechSlot';
import { useReadingEscape } from './useReadingEscape';
import { useEdgeSwipeBack } from './useEdgeSwipeBack';
import { useRealLifeList } from './useRealLifeList';

const sentenceKey = (_index: number, sentence: RealLifeSentence) => sentence.id;
const listComponents = { Footer: () => <div className="h-[calc(6rem+env(safe-area-inset-bottom))]" /> };
/** Every state's pill has one width, so a row's pill doesn't change size when its state changes. */
const STATE_PILL = 'flex min-w-[4.5rem] shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[10px]';

interface RealLifeSentenceRowProps {
  sentence: RealLifeSentence;
  /** The collection's accent, for the position badge. */
  softClass: string;
  saved: boolean;
  /** Favorited into the Sentences tab: the row's bookmark is filled. */
  favorite: boolean;
  /** Where the line stands in review, at the list's clock: its pill, and Reviewed until it's memorized. */
  state: SentenceReviewState;
  masteryPercent: number;
  onOpen: (sentence: RealLifeSentence) => void;
  /** Reviewed: records a review of the line. The list guards it, so one press reviews one row. */
  onMarkReviewed: (sentence: RealLifeSentence) => void;
  /** Favorites the line into the Sentences tab, or takes its favorite away. */
  onToggleFavorite: (sentence: RealLifeSentence) => void;
  /** Hears each read the row's speaker starts. The list keeps it, since the read goes on when the row scrolls away. */
  onPlaybackStart: (handle: SpeakHandle) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/** A line of a collection. Rows re-render only when their own sentence or progress changes, not for every
 *  keystroke in the search box or every change elsewhere in the library. */
export const RealLifeSentenceRow = React.memo(function RealLifeSentenceRow({
  sentence,
  softClass,
  saved,
  favorite,
  state,
  masteryPercent,
  onOpen,
  onMarkReviewed,
  onToggleFavorite,
  onPlaybackStart,
  findSaved,
  onOpenCard,
}: RealLifeSentenceRowProps) {
  return (
    <div className="mx-auto w-full max-w-5xl px-3 pt-2 sm:px-4">
      <article
        role="button"
        tabIndex={0}
        onClick={() => onOpen(sentence)}
        onKeyDown={activateOnEnterOrSpace(() => onOpen(sentence))}
        className="group cursor-pointer rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all hover:border-indigo-200 hover:shadow-md sm:p-4"
        title="Open the full sentence lesson"
      >
        <div className="flex items-start gap-3">
          <span className={`mt-0.5 flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1 text-[10px] font-bold tabular-nums ${softClass}`}>
            {sentence.position}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm leading-relaxed text-slate-800 sm:text-base">
              <HighlightedSentence
                text={sentence.markedText}
                itemWord={sentence.focus}
                findSaved={findSaved}
                onOpenCard={onOpenCard}
                studiedItemInteractive={false}
              />
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <span className="truncate text-[11px] font-semibold text-slate-400">{sentence.sectionTitle}</span>
              {saved && (
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-600">
                  <BookmarkCheck size={11} /> Saved
                </span>
              )}
              {state === 'memorized' ? (
                <span className={`${STATE_PILL} gap-1 bg-emerald-50 font-bold text-emerald-700`}>
                  <CheckCircle2 size={11} /> {masteryPercent}%
                </span>
              ) : state === 'due' ? (
                <span className={`${STATE_PILL} bg-orange-50 font-bold text-orange-600`}>{REVIEW_FILTER_LABELS.due}</span>
              ) : (
                <span className={`${STATE_PILL} bg-slate-100 font-semibold text-slate-500`}>{REVIEW_FILTER_LABELS.unreviewed}</span>
              )}
              <div className="ml-auto flex shrink-0 items-center gap-2">
                {state !== 'memorized' && (
                  <button
                    type="button"
                    onClick={event => {
                      event.stopPropagation();
                      // A double click's second click is no second review (the list's 0.5 s guard catches a double tap's).
                      if (event.detail > 1) return;
                      onMarkReviewed(sentence);
                    }}
                    className="flex min-h-8 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
                    title="Mark as reviewed"
                  >
                    <Check size={12} /> Reviewed
                  </button>
                )}
                <SentenceSpeakerButton
                  text={sentence.text}
                  className="rounded-full p-1.5 hover:bg-indigo-50"
                  iconSize={15}
                  stopOnUnmount={false}
                  onPlaybackStart={onPlaybackStart}
                />
                <button
                  type="button"
                  onClick={event => {
                    event.stopPropagation();
                    if (event.detail > 1) return;
                    onToggleFavorite(sentence);
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${favorite ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600'}`}
                  title={favorite ? 'Favorited — find it in Sentences' : 'Favorite into Sentences'}
                  aria-label={favorite ? 'Remove from favorites' : 'Favorite this sentence'}
                  aria-pressed={favorite}
                >
                  <Bookmark size={15} fill={favorite ? 'currentColor' : 'none'} />
                </button>
                <ArrowRight size={15} className="text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-400" />
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
});

interface RealLifeCollectionScreenProps {
  collection: RealLifeCollection;
  progressIndex: CatalogProgressIndex;
  /** The learner's favorites of this catalog's lines, by catalog sentence id (catalogFavorites.ts). */
  favorites: ReadonlyMap<string, StoredItem>;
  onClose: () => void;
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
  /** Favorites a line into the Sentences tab, or takes its favorite away. */
  onToggleCatalogFavorite: (sentence: RealLifeSentence) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/**
 * A collection's lines, narrowed by theme, review state and search, and Study for the theme and search in view. Its
 * parent mounts it afresh for each collection opened, so every collection starts on All with an empty search, counting
 * what's due from the time it opened (useRealLifeList).
 */
export function RealLifeCollectionScreen({
  collection,
  progressIndex,
  favorites,
  onClose,
  onOpenSentence,
  onUpdateSRS,
  isSentenceSaved,
  onToggleCatalogFavorite,
  onScroll,
  findSaved,
  onOpenCard,
}: RealLifeCollectionScreenProps) {
  const { scope, query, setQuery, setSectionId, setReviewFilter, now, noteOpened } = useRealLifeList();
  const { sectionId, reviewFilter } = scope;

  // Esc clears the search, then goes back to the collections, unless a layer above (a lesson, the word popup, a dialog,
  // the search sheet) takes it, or a lesson or popup still loading, or crashed, covers the page. In the search box too:
  // the escape stack leaves an Esc that ends a composition in the input method (which Safari reports as keyCode 229) to
  // the input method.
  useReadingEscape(() => (query ? setQuery('') : onClose()));
  // A rightward swipe anywhere goes back the same way (useEdgeSwipeBack): with a search typed, it clears that first.
  const edgeSwipeBack = useEdgeSwipeBack(() => (query ? setQuery('') : onClose()));

  const progress = useMemo(
    () => summarizeCatalogProgress(collection.sentences, progressIndex, now),
    [collection, now, progressIndex],
  );

  const filtered = useMemo(
    () => filterRealLifeSentences(collection.sentences, scope, progressIndex, now),
    [collection, scope, progressIndex, now],
  );

  // Study takes the theme and the search in view but not the review chip: due reviews first, then new lines.
  const studyQueue = useMemo(() => buildCatalogQueue(
    filterRealLifeSentences(collection.sentences, { ...scope, reviewFilter: 'all' }, progressIndex, now),
    progressIndex,
    now,
  ), [collection, scope, progressIndex, now]);
  const studyLabel = studyButtonLabel(studyQueue);

  // The list catches up with the time behind the sentence that opens, out of sight.
  const openSentence = (ordered: readonly RealLifeSentence[], index: number) => {
    onOpenSentence(buildRealLifeStudyItems(ordered, progressIndex, Date.now()), index);
    noteOpened();
  };

  const startStudy = () => {
    openSentence(studyQueue.sentences, 0);
  };

  // Row callbacks stay stable, so typing in the search box doesn't re-render the rows on screen.
  const latest = useLatest({ filtered, openSentence });
  const openFromList = useCallback((sentence: RealLifeSentence) => {
    const { filtered, openSentence } = latest.current;
    openSentence(filtered, filtered.indexOf(sentence));
  }, [latest]);
  // One Reviewed per press across the list: under the New and Due chips a reviewed row leaves, and the row taking
  // its place mustn't take a second tap meant for the first (one within 0.5 s of the last review is ignored).
  const lastListReviewAt = useRef(-Infinity);
  const markReviewed = useCallback((sentence: RealLifeSentence) => {
    if (!acceptListReview(lastListReviewAt, Date.now())) return;
    void onUpdateSRS(catalogProgressItemId('real-life', sentence.id), 'good', { seedItem: createRealLifeProgressItem(sentence) });
  }, [onUpdateSRS]);
  const toggleFavorite = useCallback((sentence: RealLifeSentence) => {
    onToggleCatalogFavorite(sentence);
  }, [onToggleCatalogFavorite]);
  // A sentence read from a row's speaker plays on when its row goes: Virtuoso unmounts a row that scrolls out of view,
  // and a filter or a review can take one out of the list. So the list keeps the read rather than the row, and stops it
  // when the collection closes or the tab is left (a hidden tab's effects are cleaned up).
  const [speech] = useState(createSpeechSlot);
  useEffect(() => () => speech.stop(), [speech]);
  const softClass = collectionStyle[collection.accent].soft;
  const renderSentence = useCallback((_index: number, sentence: RealLifeSentence) => {
    const progressItem = progressIndex.get(sentence.id);
    const state = sentenceReviewState(progressItem?.srs, now);
    return (
      <RealLifeSentenceRow
        sentence={sentence}
        softClass={softClass}
        saved={isSentenceSaved(sentence.text)}
        favorite={favorites.has(sentence.id)}
        state={state}
        masteryPercent={progressItem?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(progressItem.srs).percentage) : 0}
        onOpen={openFromList}
        onMarkReviewed={markReviewed}
        onToggleFavorite={toggleFavorite}
        onPlaybackStart={speech.remember}
        findSaved={findSaved}
        onOpenCard={onOpenCard}
      />
    );
  }, [now, progressIndex, favorites, softClass, isSentenceSaved, openFromList, markReviewed, toggleFavorite, speech, findSaved, onOpenCard]);

  const style = collectionStyle[collection.accent];
  const CollectionIcon = style.icon;

  // An empty list names what emptied it, the search, the review filter or the theme, and offers to clear each.
  const shownQuery = scope.query;
  const filtersActive = reviewFilter !== 'all' || sectionId !== 'all';
  const emptyScope = [
    'No',
    reviewFilter === 'all' ? '' : REVIEW_FILTER_LABELS[reviewFilter].toLowerCase(),
    'conversations',
    sectionId === 'all' ? '' : `in ${collection.sections.find(section => section.id === sectionId)?.title ?? 'this theme'}`,
  ].filter(Boolean).join(' ');

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50" style={{ touchAction: 'pan-y pinch-zoom' }} {...edgeSwipeBack}>
      <header className="z-10 shrink-0 border-b border-slate-200 bg-white px-3 pb-3 pt-3 sm:px-4">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              title="Back to Real Life collections"
              aria-label="Back to Real Life collections"
            >
              <ArrowLeft size={19} />
            </button>
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${style.soft}`}>
              <CollectionIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">{collection.title}</h1>
                <span className="shrink-0 text-xs font-medium text-slate-400">{collection.sentences.length}</span>
              </div>
              {/* On a phone the stats strip is left out, and its first two numbers take the description's place. */}
              <p className="truncate text-[11px] text-slate-500 sm:hidden">
                {progress.masteryScore}% mastery · {progress.reviewed}/{progress.total} reviewed
              </p>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block sm:text-xs">{collection.description}</p>
            </div>
            <span className={`hidden rounded-full px-2.5 py-1 text-xs font-bold sm:inline-flex ${style.soft}`}>
              {collection.level}
            </span>
            {/* Wide enough for 'Practice' and 'Study 999', so a changing count never moves the header. */}
            <button
              type="button"
              onClick={startStudy}
              disabled={studyQueue.sentences.length === 0}
              className="flex min-h-10 min-w-[6.5rem] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              title={`${studyLabel === 'Practice' ? 'Practice' : 'Study'} ${collection.title}`}
            >
              <Play size={14} fill="currentColor" /> <span className="tabular-nums">{studyLabel}</span>
            </button>
          </div>

          <div className="mt-3 hidden grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-center sm:grid">
            <div><p className="text-sm font-bold text-slate-800">{progress.masteryScore}%</p><p className="text-[10px] text-slate-400">mastery</p></div>
            <div><p className="text-sm font-bold text-slate-800">{progress.reviewed}/{progress.total}</p><p className="text-[10px] text-slate-400">reviewed</p></div>
            <div><p className="text-sm font-bold text-orange-600">{progress.due}</p><p className="text-[10px] text-slate-400">due · {progress.unreviewed} new</p></div>
          </div>

          <div className="relative mt-3">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={`Search ${collection.title.toLocaleLowerCase('en-US')}…`}
              aria-label={`Search ${collection.title}`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-sm text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white"
              autoComplete="off"
              autoCapitalize="off"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-0.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-slate-400 hover:text-slate-600"
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {([
              ['all', progress.total],
              ['unreviewed', progress.unreviewed],
              ['due', progress.due],
              ['memorized', progress.memorized],
            ] as [SentenceReviewFilter, number][]).map(([key, count]) => (
              <button
                type="button"
                key={key}
                onClick={() => setReviewFilter(key)}
                aria-pressed={reviewFilter === key}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${reviewFilter === key ? style.active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {REVIEW_FILTER_LABELS[key]} <span className={reviewFilter === key ? 'text-white/70' : 'text-slate-400'}>{count}</span>
              </button>
            ))}
          </div>

          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setSectionId('all')}
              aria-pressed={sectionId === 'all'}
              className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${sectionId === 'all' ? style.active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              All {collection.sentences.length}
            </button>
            {collection.sections.map(section => (
              <button
                type="button"
                key={section.id}
                onClick={() => setSectionId(section.id)}
                aria-pressed={sectionId === section.id}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${sectionId === section.id ? style.active : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                title={section.description}
              >
                {section.title} <span className={sectionId === section.id ? 'text-white/70' : 'text-slate-400'}>{section.sentences.length}</span>
              </button>
            ))}
          </div>

          {collection.sourceNote && (
            <details className="mt-2 rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950">
              <summary className="cursor-pointer font-bold">Methodology &amp; public sources</summary>
              <p className="mt-1.5 leading-relaxed text-amber-900/80">{collection.sourceNote}</p>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                {collection.sourceLinks?.map(link => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:text-amber-950 hover:underline"
                  >
                    {link.label} <ExternalLink size={10} />
                  </a>
                ))}
              </div>
            </details>
          )}
        </div>
      </header>

      {filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
          <Search size={42} className="mb-3 text-slate-200" />
          <p className="text-sm font-medium text-slate-500">
            {shownQuery ? `${emptyScope} match “${shownQuery}”` : emptyScope}
          </p>
          <div className="mt-1 flex gap-4">
            {query && (
              <button type="button" onClick={() => setQuery('')} className="min-h-8 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                Clear search
              </button>
            )}
            {filtersActive && (
              <button type="button" onClick={() => { setReviewFilter('all'); setSectionId('all'); }} className="min-h-8 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                Show all conversations
              </button>
            )}
          </div>
        </div>
      ) : (
        <Virtuoso
          className="min-h-0 flex-1"
          style={{ touchAction: 'pan-y pinch-zoom' }}
          data={filtered}
          overscan={400}
          onScroll={onScroll}
          components={listComponents}
          computeItemKey={sentenceKey}
          itemContent={renderSentence}
        />
      )}
    </div>
  );
}
