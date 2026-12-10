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
  Trash2,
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
import type { RedNoteCollection, RedNoteSentence } from '../../services/rednoteCatalog';
import { buildRedNoteStudyItems, createRedNoteProgressItem } from '../../services/rednoteProgress';
import { summarizeCatalogProgress, type CatalogProgressIndex } from '../../services/catalogProgress';
import { catalogProgressItemId } from '../../services/catalogProgressIdentity';
import { buildCatalogQueue, studyButtonLabel } from '../../services/catalogQueue';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { REVIEW_FILTER_LABELS, sentenceReviewState, type SentenceReviewState } from '../../services/sentenceReviewState';
import { useLatest } from '../../hooks/useStableValue';
import { useListClock } from '../../hooks/useNow';
import { collectionStyle } from './realLifeStyle';
import { filterRedNoteSentences, type RedNoteListScope } from './rednoteFilter';
import { useRedNoteLineDelete } from './useRedNoteLineDelete';
import { createSpeechSlot } from './speechSlot';
import { useReadingEscape } from './useReadingEscape';
import { useEdgeSwipeBack } from './useEdgeSwipeBack';

const sentenceKey = (_index: number, sentence: RedNoteSentence) => sentence.id;
const listComponents = { Footer: () => <div className="h-[calc(6rem+env(safe-area-inset-bottom))]" /> };
/** Every state's pill has one width, so a row's pill doesn't change size when its state changes. */
const STATE_PILL = 'flex min-w-[4.5rem] shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[10px]';

interface RedNoteSentenceRowProps {
  sentence: RedNoteSentence;
  saved: boolean;
  /** Favorited into the Sentences tab: the row's bookmark is filled. */
  favorite: boolean;
  /** Where the line stands in review, at the list's clock: its pill, and Reviewed until it's memorized. */
  state: SentenceReviewState;
  masteryPercent: number;
  onOpen: (sentence: RedNoteSentence) => void;
  /** Reviewed: records a review of the line. The list guards it, so one press reviews one row. */
  onMarkReviewed: (sentence: RedNoteSentence) => void;
  /** Favorites the line into the Sentences tab, or takes its favorite away. */
  onToggleFavorite: (sentence: RedNoteSentence) => void;
  /** Deletes the line from the learner's scenes; without it the row offers no Delete. */
  onDelete?: (sentence: RedNoteSentence) => void;
  /** Hears each read the row's speaker starts. The list keeps it, since the read goes on when the row scrolls away. */
  onPlaybackStart: (handle: SpeakHandle) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/**
 * One line of an episode, as the card's front: the real frame on the left, the complete sentence and its IPA on
 * the right. Opening it opens the sentence lesson, where the card flips to its SentenceAnalysisView — the same
 * flow as a Real Life line.
 */
export const RedNoteSentenceRow = React.memo(function RedNoteSentenceRow({
  sentence,
  saved,
  favorite,
  state,
  masteryPercent,
  onOpen,
  onMarkReviewed,
  onToggleFavorite,
  onDelete,
  onPlaybackStart,
  findSaved,
  onOpenCard,
}: RedNoteSentenceRowProps) {
  return (
    <div className="mx-auto w-full max-w-5xl px-3 pt-2 sm:px-4">
      <article
        role="button"
        tabIndex={0}
        onClick={() => onOpen(sentence)}
        onKeyDown={activateOnEnterOrSpace(() => onOpen(sentence))}
        className="group cursor-pointer rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:border-indigo-200 hover:shadow-md sm:p-3.5"
        title="Open the full sentence lesson"
      >
        <div className="flex items-start gap-3">
          <div className="relative shrink-0">
            <img
              src={`/${sentence.image}`}
              alt=""
              loading="lazy"
              className="h-24 w-[3.375rem] rounded-lg object-cover sm:h-28 sm:w-[3.94rem]"
            />
            <span className="absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-md bg-black/55 px-1 text-[10px] font-bold tabular-nums text-white">
              {sentence.position}
            </span>
          </div>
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
            <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-indigo-700 sm:text-xs">{sentence.ipa}</p>
            {sentence.sourceText && (
              <p className="mt-1 text-[11px] leading-relaxed text-amber-700">
                <span lang="zh-CN" className="font-semibold">原字幕：</span>{sentence.sourceText}
              </p>
            )}
            <div className="mt-2 flex items-center gap-2">
              {sentence.speaker && (
                <span lang="zh-CN" className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                  {sentence.speaker}
                </span>
              )}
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
                  audioUrl={sentence.audio ? `/${sentence.audio}` : undefined}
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
                {onDelete && (
                  <button
                    type="button"
                    onClick={event => {
                      event.stopPropagation();
                      if (event.detail > 1) return;
                      onDelete(sentence);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    title="Delete this line — the undo pill brings it back"
                    aria-label="Delete this sentence"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                <ArrowRight size={15} className="text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-400" />
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
});

interface RedNoteCollectionScreenProps {
  collection: RedNoteCollection;
  progressIndex: CatalogProgressIndex;
  /** The learner's favorites, by catalog sentence id (rednoteFavorites.ts), from the same items as the progress. */
  favorites: ReadonlyMap<string, StoredItem>;
  onClose: () => void;
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
  /** Favorites a line into the Sentences tab, or takes its favorite away. */
  onToggleRedNoteFavorite: (sentence: RedNoteSentence) => void;
  /** Deletes a line from the learner's scenes (its favorite goes with it); the undo pill offers it back. */
  onDeleteSentence: (sentence: RedNoteSentence) => void;
  /** Deletes the whole episode from the learner's scenes (its lines' favorites go with it). */
  onDeleteCollection: () => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/**
 * An episode's lines, narrowed by review state and search, and Study for the search in view. Its parent mounts
 * it afresh for each episode opened, so every episode starts on All with an empty search, counting what's due
 * from the time it opened (useListClock, as the Real Life list does).
 */
export function RedNoteCollectionScreen({
  collection,
  progressIndex,
  favorites,
  onClose,
  onOpenSentence,
  onUpdateSRS,
  isSentenceSaved,
  onToggleRedNoteFavorite,
  onDeleteSentence,
  onDeleteCollection,
  onScroll,
  findSaved,
  onOpenCard,
}: RedNoteCollectionScreenProps) {
  const [reviewFilter, setReviewFilter] = useState<SentenceReviewFilter>('all');
  const [query, setQuery] = useState('');
  const scope = useMemo<RedNoteListScope>(() => ({ reviewFilter, query: query.trim() }), [reviewFilter, query]);
  const { now, noteOpened } = useListClock(scope);

  useReadingEscape(() => (query ? setQuery('') : onClose()));
  // A rightward swipe anywhere goes back the same way (useEdgeSwipeBack): with a search typed, it clears that first.
  const edgeSwipeBack = useEdgeSwipeBack(() => (query ? setQuery('') : onClose()));

  const progress = useMemo(
    () => summarizeCatalogProgress(collection.sentences, progressIndex, now),
    [collection, now, progressIndex],
  );

  const filtered = useMemo(
    () => filterRedNoteSentences(collection.sentences, scope, progressIndex, now),
    [collection, scope, progressIndex, now],
  );

  // Study takes the search in view but not the review chip: due reviews first, then new lines.
  const studyQueue = useMemo(() => buildCatalogQueue(
    filterRedNoteSentences(collection.sentences, { reviewFilter: 'all', query: scope.query }, progressIndex, now),
    progressIndex,
    now,
  ), [collection, scope, progressIndex, now]);
  const studyLabel = studyButtonLabel(studyQueue);

  const openSentence = (ordered: readonly RedNoteSentence[], index: number) => {
    onOpenSentence(buildRedNoteStudyItems(ordered, progressIndex, Date.now()), index);
    noteOpened();
  };

  const startStudy = () => {
    openSentence(studyQueue.sentences, 0);
  };

  const latest = useLatest({ filtered, openSentence });
  const openFromList = useCallback((sentence: RedNoteSentence) => {
    const { filtered, openSentence } = latest.current;
    openSentence(filtered, filtered.indexOf(sentence));
  }, [latest]);
  // One Reviewed per press across the list, as on the Real Life list (its 0.5 s guard).
  const lastListReviewAt = useRef(-Infinity);
  const markReviewed = useCallback((sentence: RedNoteSentence) => {
    if (!acceptListReview(lastListReviewAt, Date.now())) return;
    void onUpdateSRS(catalogProgressItemId('rednote', sentence.id), 'good', { seedItem: createRedNoteProgressItem(sentence) });
  }, [onUpdateSRS]);
  // A read from a row's speaker plays on when its row goes (Virtuoso unmounts scrolled-out rows): the screen
  // keeps the read, and stops it when the episode closes or the tab is left.
  const [speech] = useState(createSpeechSlot);
  useEffect(() => () => speech.stop(), [speech]);
  const toggleFavorite = useCallback((sentence: RedNoteSentence) => {
    onToggleRedNoteFavorite(sentence);
  }, [onToggleRedNoteFavorite]);
  // The list's line Delete, guarded like the line's lesson (useRedNoteLineDelete): one deletion per press.
  const deleteSentence = useRedNoteLineDelete(onDeleteSentence);
  const renderSentence = useCallback((_index: number, sentence: RedNoteSentence) => {
    const progressItem = progressIndex.get(sentence.id);
    const state = sentenceReviewState(progressItem?.srs, now);
    return (
      <RedNoteSentenceRow
        sentence={sentence}
        saved={isSentenceSaved(sentence.text)}
        favorite={favorites.has(sentence.id)}
        state={state}
        masteryPercent={progressItem?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(progressItem.srs).percentage) : 0}
        onOpen={openFromList}
        onMarkReviewed={markReviewed}
        onToggleFavorite={toggleFavorite}
        onDelete={deleteSentence}
        onPlaybackStart={speech.remember}
        findSaved={findSaved}
        onOpenCard={onOpenCard}
      />
    );
  }, [now, progressIndex, favorites, isSentenceSaved, openFromList, markReviewed, toggleFavorite, deleteSentence, speech, findSaved, onOpenCard]);

  const style = collectionStyle[collection.accent];
  const CollectionIcon = style.icon;
  const shownQuery = scope.query;
  const emptyScope = [
    'No',
    reviewFilter === 'all' ? '' : REVIEW_FILTER_LABELS[reviewFilter].toLowerCase(),
    'sentences',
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
              title="Back to RedNote episodes"
              aria-label="Back to RedNote episodes"
            >
              <ArrowLeft size={19} />
            </button>
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${style.soft}`}>
              <CollectionIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h1 lang="zh-CN" className="truncate text-base font-bold text-slate-900 sm:text-lg">{collection.title}</h1>
                <span className="shrink-0 text-xs font-medium text-slate-400">{collection.sentences.length}</span>
              </div>
              <p className="truncate text-[11px] text-slate-500 sm:hidden">
                {progress.masteryScore}% mastery · {progress.reviewed}/{progress.total} reviewed
              </p>
              <p lang="zh-CN" className="hidden truncate text-[11px] text-slate-500 sm:block sm:text-xs">{collection.description}</p>
            </div>
            <span className={`hidden rounded-full px-2.5 py-1 text-xs font-bold sm:inline-flex ${style.soft}`}>
              {collection.level}
            </span>
            <button
              type="button"
              onClick={onDeleteCollection}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
              title="Delete this episode — the undo pill brings it back"
              aria-label="Delete this episode"
            >
              <Trash2 size={17} />
            </button>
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
              placeholder="Search this episode…"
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
            <a
              href={collection.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
            >
              <span lang="zh-CN">小红书原视频</span> <ExternalLink size={11} />
            </a>
          </div>

          {collection.sourceNote && (
            <p lang="zh-CN" className="mt-2 text-[11px] text-slate-400">{collection.sourceNote}</p>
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
            {reviewFilter !== 'all' && (
              <button type="button" onClick={() => setReviewFilter('all')} className="min-h-8 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                Show all sentences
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
