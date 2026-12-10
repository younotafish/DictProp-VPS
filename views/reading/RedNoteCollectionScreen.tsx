import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, ExternalLink, Footprints, Play, Trash2 } from 'lucide-react';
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
import { collectionActivity, noteCollectionOpened, resumeLine, endCrossCollectionRun, type CollectionVisit } from '../../services/catalogPlace';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { sentenceReviewState, type SentenceReviewState } from '../../services/sentenceReviewState';
import { useLatest } from '../../hooks/useStableValue';
import { useListClock } from '../../hooks/useNow';
import { collectionStyle } from './realLifeStyle';
import { filterRedNoteSentences, type RedNoteListScope } from './rednoteFilter';
import { useGuardedDelete } from './useGuardedDelete';
import { createSpeechSlot } from './speechSlot';
import { useReadingEscape } from './useReadingEscape';
import { useEdgeSwipeBack } from './useEdgeSwipeBack';
import {
  EmptyFilteredList, MarkReviewedButton, ReviewFilterBar, ReviewStatePill, RowDeleteButton, RowIconButton,
} from './catalogListParts';

const sentenceKey = (_index: number, sentence: RedNoteSentence) => sentence.id;

interface RedNoteSentenceRowProps {
  sentence: RedNoteSentence;
  saved: boolean;
  /** Favorited into the Sentences tab: the row's bookmark is filled. */
  favorite: boolean;
  /** Where the line stands in review, at the list's clock: its pill, and Got it until it's memorized. */
  state: SentenceReviewState;
  masteryPercent: number;
  /** The line the learner picks up at (services/catalogPlace): the row says so. */
  resumeHere: boolean;
  onOpen: (sentence: RedNoteSentence) => void;
  /** Got it: records a review of the line. The list guards it, so one press reviews one row. */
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
 * One line of an episode, as the card's front: the real frame on the left; the complete sentence, its IPA and
 * who says it on the right; and along the bottom its review pill and its actions (Got it, hear it, favorite it
 * into Sentences, delete it). Opening it opens the sentence lesson, where the card flips to its analysis.
 */
export const RedNoteSentenceRow = React.memo(function RedNoteSentenceRow({
  sentence,
  saved,
  favorite,
  state,
  masteryPercent,
  resumeHere,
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
        className={`group cursor-pointer rounded-2xl border bg-white p-3 shadow-sm transition-all hover:shadow-md sm:p-3.5 ${
          resumeHere ? 'border-indigo-300 ring-2 ring-indigo-100' : 'border-slate-200 hover:border-indigo-200'
        }`}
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
            {resumeHere && (
              <p className="mb-1 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-600">
                <Footprints size={11} /> Pick up here
              </p>
            )}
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
            {(sentence.speaker || (saved && !favorite)) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {sentence.speaker && (
                  <span lang="zh-CN" className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                    {sentence.speaker}
                  </span>
                )}
                {saved && !favorite && (
                  <span className="flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-600">
                    <BookmarkCheck size={11} /> Saved
                  </span>
                )}
              </div>
            )}
            <div className="mt-2 flex items-center gap-1">
              <ReviewStatePill state={state} masteryPercent={masteryPercent} />
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                {state !== 'memorized' && <MarkReviewedButton onPress={() => onMarkReviewed(sentence)} />}
                <SentenceSpeakerButton
                  text={sentence.text}
                  audioUrl={sentence.audio ? `/${sentence.audio}` : undefined}
                  className="rounded-full p-2 hover:bg-indigo-50"
                  iconSize={16}
                  stopOnUnmount={false}
                  onPlaybackStart={onPlaybackStart}
                />
                <RowIconButton
                  label={favorite ? 'Remove from favorites' : 'Favorite this sentence'}
                  title={favorite ? 'Favorited — find it in Sentences' : 'Favorite into Sentences'}
                  pressed={favorite}
                  onPress={() => onToggleFavorite(sentence)}
                >
                  <Bookmark size={15} fill={favorite ? 'currentColor' : 'none'} />
                </RowIconButton>
                {onDelete && <RowDeleteButton noun="sentence" onPress={() => onDelete(sentence)} />}
                <ArrowRight size={15} className="ml-0.5 hidden text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-400 sm:block" />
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
  /** This device's last visit to the episode (services/catalogPlace), read as the screen opens. */
  visit: CollectionVisit | undefined;
  onClose: () => void;
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
  /** Favorites a line into the Sentences tab, or takes its favorite away. */
  onToggleRedNoteFavorite: (sentence: RedNoteSentence) => void;
  /** Deletes a line from the learner's scenes (a favorite saved from it stays); the undo pill offers it back. */
  onDeleteSentence: (sentence: RedNoteSentence) => void;
  /** Deletes the whole episode from the learner's scenes (favorites saved from its lines stay). */
  onDeleteCollection: () => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/**
 * An episode's lines, narrowed by review state and search, and Study for the search in view. Its parent mounts
 * it afresh for each episode opened, so every episode starts on All with an empty search, scrolled to the line
 * the learner picks up at (services/catalogPlace) and counting what's due from the time it opened.
 */
export function RedNoteCollectionScreen({
  collection,
  progressIndex,
  favorites,
  visit,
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

  // Where the learner picks up (services/catalogPlace): the row marked "Pick up here". It follows them — a line
  // shown in a lesson or a Got it on the list moves it on — while the list's first scroll is the place as the
  // screen opened, so the list doesn't jump under them.
  const resume = useMemo(() => {
    const lines = { id: collection.id, lines: collection.sentences };
    return resumeLine(lines, collectionActivity(lines, visit, progressIndex), progressIndex, now);
  }, [collection, visit, progressIndex, now]);
  const [initialTopIndex] = useState(() => Math.max(0, (resume?.index ?? 0) - 1));
  // Opening the episode is a visit, noted after the place above was read from the previous one.
  useEffect(() => { noteCollectionOpened('rednote', collection.id); }, [collection.id]);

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
    endCrossCollectionRun('rednote');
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
  // One Got it per press across the list, as on the Real Life list (its 0.5 s guard).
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
  // The list's line Delete and the episode's, guarded like the line's lesson (useGuardedDelete): one per press.
  const deleteSentence = useGuardedDelete(onDeleteSentence);
  const deleteCollection = useGuardedDelete(onDeleteCollection);
  const resumeId = resume?.line.id ?? null;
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
        resumeHere={sentence.id === resumeId}
        onOpen={openFromList}
        onMarkReviewed={markReviewed}
        onToggleFavorite={toggleFavorite}
        onDelete={deleteSentence}
        onPlaybackStart={speech.remember}
        findSaved={findSaved}
        onOpenCard={onOpenCard}
      />
    );
  }, [now, progressIndex, favorites, isSentenceSaved, resumeId, openFromList, markReviewed, toggleFavorite, deleteSentence, speech, findSaved, onOpenCard]);

  // The list's foot: room above the tab bar, and the episode's Delete, out of the way of the header's Study.
  const listComponents = useMemo(() => ({
    Footer: () => (
      <div className="mx-auto flex max-w-5xl justify-center px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
        <button
          type="button"
          onClick={() => deleteCollection(undefined)}
          className="flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 size={14} /> Delete this episode
        </button>
      </div>
    ),
  }), [deleteCollection]);

  const style = collectionStyle[collection.accent];
  const CollectionIcon = style.icon;
  const shownQuery = scope.query;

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
            <span className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:flex ${style.soft}`}>
              <CollectionIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h1 lang="zh-CN" className="truncate text-base font-bold text-slate-900 sm:text-lg">{collection.title}</h1>
                <span className="shrink-0 text-xs font-medium text-slate-400">{collection.sentences.length}</span>
              </div>
              <p className="truncate text-[11px] text-slate-500 sm:hidden">
                {progress.reviewed}/{progress.total} reviewed · {progress.due} due · {progress.masteryScore}% mastery
              </p>
              <p lang="zh-CN" className="hidden truncate text-[11px] text-slate-500 sm:block sm:text-xs">{collection.description}</p>
            </div>
            <span className={`hidden rounded-full px-2.5 py-1 text-xs font-bold sm:inline-flex ${style.soft}`}>
              {collection.level}
            </span>
            <button
              type="button"
              onClick={startStudy}
              disabled={studyQueue.sentences.length === 0}
              className="flex min-h-10 min-w-[6.5rem] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              title={`${studyLabel === 'Practice' ? 'Practice' : 'Study'} ${collection.title}: due lines first, then new ones`}
            >
              <Play size={14} fill="currentColor" /> <span className="tabular-nums">{studyLabel}</span>
            </button>
          </div>

          <div className="mt-3 hidden grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-center sm:grid">
            <div><p className="text-sm font-bold text-slate-800">{progress.masteryScore}%</p><p className="text-[10px] text-slate-400">mastery</p></div>
            <div><p className="text-sm font-bold text-slate-800">{progress.reviewed}/{progress.total}</p><p className="text-[10px] text-slate-400">reviewed</p></div>
            <div><p className="text-sm font-bold text-orange-600">{progress.due}</p><p className="text-[10px] text-slate-400">due · {progress.unreviewed} new</p></div>
          </div>

          <ReviewFilterBar
            query={query}
            onQueryChange={setQuery}
            placeholder="Search this episode…"
            searchLabel={`Search ${collection.title}`}
            reviewFilter={reviewFilter}
            onReviewFilterChange={setReviewFilter}
            summary={progress}
            activeChipClass={style.active}
            trailing={(
              <a
                href={collection.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
              >
                <span lang="zh-CN">小红书原视频</span> <ExternalLink size={11} />
              </a>
            )}
          />

          {collection.sourceNote && (
            <p lang="zh-CN" className="mt-2 text-[11px] text-slate-400">{collection.sourceNote}</p>
          )}
        </div>
      </header>

      {filtered.length === 0 ? (
        <EmptyFilteredList
          noun="sentences"
          query={shownQuery}
          reviewFilter={reviewFilter}
          onClearQuery={() => setQuery('')}
          onShowAll={() => setReviewFilter('all')}
        />
      ) : (
        <Virtuoso
          className="min-h-0 flex-1"
          style={{ touchAction: 'pan-y pinch-zoom' }}
          data={filtered}
          overscan={400}
          // The place is an index into the whole list: it applies only while the list is the whole list (a
          // list remounted under a filter or a search, after an empty one, starts at its top).
          initialTopMostItemIndex={reviewFilter === 'all' && !scope.query ? initialTopIndex : 0}
          onScroll={onScroll}
          components={listComponents}
          computeItemKey={sentenceKey}
          itemContent={renderSentence}
        />
      )}
    </div>
  );
}
