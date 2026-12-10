import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, ExternalLink, Footprints, Play, Trash2 } from 'lucide-react';
import { Virtuoso } from 'react-virtuoso';
import type { ReviewRating, StoredItem } from '../../types';
import { activateOnEnterOrSpace } from '../../components/activateOnKey';
import { SentenceSpeakerButton } from '../../components/SentenceSpeakerButton';
import { REGISTER_PRESENTATION } from '../../components/WordAnalysisView';
import type { SpeakHandle } from '../../services/neuralTts';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import { acceptListReview } from '../../services/actionGuards';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog';
import { createVocabProgressItem } from '../../services/vocabProgress';
import { summarizeCatalogProgress, type CatalogProgressIndex } from '../../services/catalogProgress';
import { catalogProgressItemId } from '../../services/catalogProgressIdentity';
import { buildCatalogQueue, studyButtonLabel } from '../../services/catalogQueue';
import { collectionActivity, noteCollectionOpened, resumeLine, type CollectionVisit } from '../../services/catalogPlace';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { sentenceReviewState, type SentenceReviewState } from '../../services/sentenceReviewState';
import { useLatest } from '../../hooks/useStableValue';
import { useListClock } from '../../hooks/useNow';
import { collectionStyle } from './realLifeStyle';
import { createSpeechSlot } from './speechSlot';
import { useReadingEscape } from './useReadingEscape';
import { useEdgeSwipeBack } from './useEdgeSwipeBack';
import { filterVocabWords, type VocabListScope } from './vocabFilter';
import { useGuardedDelete } from './useGuardedDelete';
import {
  EmptyFilteredList, MarkReviewedButton, ReviewFilterBar, ReviewStatePill, RowDeleteButton, RowIconButton,
} from './catalogListParts';

const wordKey = (_index: number, word: VocabWord) => word.id;

interface VocabWordRowProps {
  word: VocabWord;
  /** Favorited into the Notebook: the row's bookmark is filled. */
  favorite: boolean;
  /** Where the word stands in review, at the list's clock: its pill, and Got it until it's memorized. */
  state: SentenceReviewState;
  masteryPercent: number;
  /** The word the learner picks up at (services/catalogPlace): the row says so. */
  resumeHere: boolean;
  onOpen: (word: VocabWord) => void;
  /** Got it: records a review of the word. The list guards it, so one press reviews one row. */
  onMarkReviewed: (word: VocabWord) => void;
  /** Favorites the word into the Notebook, or takes its favorite away. */
  onToggleFavorite: (word: VocabWord) => void;
  /** Deletes the word from the learner's theme; the undo pill brings it back. */
  onDelete: (word: VocabWord) => void;
  /** Hears each read the row's speaker starts. The list keeps it, since the read goes on when the row scrolls away. */
  onPlaybackStart: (handle: SpeakHandle) => void;
}

/**
 * One word of a theme, as its card's front: the picture on the left, the word big with its IPA, its Chinese
 * and its register on the right, and along the bottom its review pill and its actions (Got it, hear it,
 * favorite it into the Notebook, delete it). Opening it opens the word card.
 */
export const VocabWordRow = React.memo(function VocabWordRow({
  word, favorite, state, masteryPercent, resumeHere, onOpen, onMarkReviewed, onToggleFavorite, onDelete, onPlaybackStart,
}: VocabWordRowProps) {
  return (
    <div className="mx-auto w-full max-w-5xl px-3 pt-2 sm:px-4">
      <article
        role="button"
        tabIndex={0}
        onClick={() => onOpen(word)}
        onKeyDown={activateOnEnterOrSpace(() => onOpen(word))}
        className={`group cursor-pointer rounded-2xl border bg-white p-3 shadow-sm transition-all hover:shadow-md sm:p-3.5 ${
          resumeHere ? 'border-teal-300 ring-2 ring-teal-100' : 'border-slate-200 hover:border-indigo-200'
        }`}
        title="Open the word card"
      >
        <div className="flex items-start gap-3">
          <div className="relative shrink-0">
            <img
              src={`/${word.image}`}
              alt=""
              loading="lazy"
              className="h-24 w-[3.375rem] rounded-lg object-cover sm:h-28 sm:w-[3.94rem]"
            />
            <span className="absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-md bg-black/55 px-1 text-[10px] font-bold tabular-nums text-white">
              {word.position}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            {resumeHere && (
              <p className="mb-0.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-700">
                <Footprints size={11} /> Pick up here
              </p>
            )}
            <p className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">{word.word}</p>
            <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed text-indigo-700 sm:text-xs">{word.ipa}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span lang="zh-CN" className="text-sm text-slate-700">{word.chinese}</span>
              <span lang="zh-CN" className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${REGISTER_PRESENTATION[word.analysis.register.level]}`}>
                {word.analysis.register.level}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-1">
              <ReviewStatePill state={state} masteryPercent={masteryPercent} />
              <div className="ml-auto flex shrink-0 items-center gap-0.5">
                {state !== 'memorized' && <MarkReviewedButton onPress={() => onMarkReviewed(word)} />}
                <SentenceSpeakerButton
                  text={word.word}
                  className="rounded-full p-2 hover:bg-indigo-50"
                  iconSize={16}
                  stopOnUnmount={false}
                  onPlaybackStart={onPlaybackStart}
                />
                <RowIconButton
                  label={favorite ? 'Remove from favorites' : 'Favorite this word'}
                  title={favorite ? 'Favorited — find it in Notebook' : 'Favorite into Notebook'}
                  pressed={favorite}
                  onPress={() => onToggleFavorite(word)}
                >
                  <Bookmark size={15} fill={favorite ? 'currentColor' : 'none'} />
                </RowIconButton>
                <RowDeleteButton noun="word" onPress={() => onDelete(word)} />
                <ArrowRight size={15} className="ml-0.5 hidden text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-400 sm:block" />
              </div>
            </div>
          </div>
        </div>
      </article>
    </div>
  );
});

interface VocabThemeScreenProps {
  theme: VocabTheme;
  progressIndex: CatalogProgressIndex;
  /** The learner's vocab favorites, by catalog word id (vocabFavorites.ts), from the Notebook's items. */
  favorites: ReadonlyMap<string, StoredItem>;
  /** This device's last visit to the theme (services/catalogPlace). */
  visit: CollectionVisit | undefined;
  onClose: () => void;
  /** Opens the word card over the theme: the run's words and where it starts. */
  onOpenReview: (words: readonly VocabWord[], index: number) => void;
  /** Favorites a word into the Notebook, or takes its favorite away. */
  onToggleVocabFavorite: (word: VocabWord) => void;
  /** Deletes a word from the learner's theme (favorites saved from it stay); the undo pill offers it back. */
  onDeleteWord: (word: VocabWord) => void;
  /** Deletes the whole theme (favorites saved from its words stay). */
  onDeleteTheme: () => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
}

/**
 * A theme's words, narrowed by review state and search, and Study for the search in view — the RedNote
 * episode list's shape. Its parent mounts it afresh for each theme opened, so every theme starts on All with
 * an empty search, scrolled to the word the learner picks up at and counting what's due from the time it opened.
 */
export function VocabThemeScreen({
  theme, progressIndex, favorites, visit, onClose, onOpenReview, onToggleVocabFavorite, onDeleteWord, onDeleteTheme,
  onUpdateSRS, onScroll,
}: VocabThemeScreenProps) {
  const [reviewFilter, setReviewFilter] = useState<SentenceReviewFilter>('all');
  const [query, setQuery] = useState('');
  const scope = useMemo<VocabListScope>(() => ({ reviewFilter, query: query.trim() }), [reviewFilter, query]);
  const { now, noteOpened } = useListClock(scope);

  // Where the learner picks up: the row marked "Pick up here", following them as they go; the list's first
  // scroll is the place as the screen opened, one row above it for context.
  const resume = useMemo(() => {
    const lines = { id: theme.id, lines: theme.words };
    return resumeLine(lines, collectionActivity(lines, visit, progressIndex), progressIndex, now);
  }, [theme, visit, progressIndex, now]);
  const [initialTopIndex] = useState(() => Math.max(0, (resume?.index ?? 0) - 1));
  useEffect(() => { noteCollectionOpened('vocab', theme.id); }, [theme.id]);

  useReadingEscape(() => (query ? setQuery('') : onClose()));
  const edgeSwipeBack = useEdgeSwipeBack(() => (query ? setQuery('') : onClose()));

  const progress = useMemo(
    () => summarizeCatalogProgress(theme.words, progressIndex, now),
    [theme, now, progressIndex],
  );
  const filtered = useMemo(
    () => filterVocabWords(theme.words, scope, progressIndex, now),
    [theme, scope, progressIndex, now],
  );

  // Study takes the search in view but not the review chip: due reviews first, then new words.
  const studyQueue = useMemo(() => buildCatalogQueue(
    filterVocabWords(theme.words, { reviewFilter: 'all', query: scope.query }, progressIndex, now),
    progressIndex,
    now,
  ), [theme, scope, progressIndex, now]);
  const studyLabel = studyButtonLabel(studyQueue);

  const openReview = (words: readonly VocabWord[], index: number) => {
    onOpenReview(words, index);
    noteOpened();
  };
  const startStudy = () => openReview(studyQueue.sentences, 0);

  const latest = useLatest({ filtered, openReview });
  const openFromList = useCallback((word: VocabWord) => {
    const { filtered, openReview } = latest.current;
    openReview(filtered, filtered.indexOf(word));
  }, [latest]);
  // One Got it per press across the list, as on the catalog lists (their 0.5 s guard).
  const lastListReviewAt = useRef(-Infinity);
  const markReviewed = useCallback((word: VocabWord) => {
    if (!acceptListReview(lastListReviewAt, Date.now())) return;
    void onUpdateSRS(catalogProgressItemId('vocab', word.id), 'good', { seedItem: createVocabProgressItem(word) });
  }, [onUpdateSRS]);
  // One deletion per press across the list, and for the theme's own Delete (useGuardedDelete).
  const deleteWord = useGuardedDelete(onDeleteWord);
  const deleteTheme = useGuardedDelete(onDeleteTheme);
  // A read from a row's speaker plays on when its row goes (Virtuoso unmounts scrolled-out rows): the screen
  // keeps the read, and stops it when the theme closes or the tab is left.
  const [speech] = useState(createSpeechSlot);
  useEffect(() => () => speech.stop(), [speech]);
  const toggleFavorite = useCallback((word: VocabWord) => {
    onToggleVocabFavorite(word);
  }, [onToggleVocabFavorite]);
  const resumeId = resume?.line.id ?? null;
  const renderWord = useCallback((_index: number, word: VocabWord) => {
    const progressItem = progressIndex.get(word.id);
    const state = sentenceReviewState(progressItem?.srs, now);
    return (
      <VocabWordRow
        word={word}
        favorite={favorites.has(word.id)}
        state={state}
        masteryPercent={progressItem?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(progressItem.srs).percentage) : 0}
        resumeHere={word.id === resumeId}
        onOpen={openFromList}
        onMarkReviewed={markReviewed}
        onToggleFavorite={toggleFavorite}
        onDelete={deleteWord}
        onPlaybackStart={speech.remember}
      />
    );
  }, [now, progressIndex, favorites, resumeId, openFromList, markReviewed, toggleFavorite, deleteWord, speech]);

  // The list's foot: room above the tab bar, and the theme's Delete, out of the way of the header's Study.
  const listComponents = useMemo(() => ({
    Footer: () => (
      <div className="mx-auto flex max-w-5xl justify-center px-3 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-6">
        <button
          type="button"
          onClick={() => deleteTheme(undefined)}
          className="flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 size={14} /> Delete this theme
        </button>
      </div>
    ),
  }), [deleteTheme]);

  const style = collectionStyle[theme.accent];
  const ThemeIcon = style.icon;

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50" style={{ touchAction: 'pan-y pinch-zoom' }} {...edgeSwipeBack}>
      <header className="z-10 shrink-0 border-b border-slate-200 bg-white px-3 pb-3 pt-3 sm:px-4">
        <div className="mx-auto max-w-5xl">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
              title="Back to vocabulary themes"
              aria-label="Back to vocabulary themes"
            >
              <ArrowLeft size={19} />
            </button>
            <span className={`hidden h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:flex ${style.soft}`}>
              <ThemeIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h1 lang="zh-CN" className="truncate text-base font-bold text-slate-900 sm:text-lg">{theme.title}</h1>
                <span className="shrink-0 text-xs font-medium text-slate-400">{theme.words.length}</span>
              </div>
              <p className="truncate text-[11px] text-slate-500 sm:hidden">
                {progress.reviewed}/{progress.total} reviewed · {progress.due} due · {progress.masteryScore}% mastery
              </p>
              <p lang="zh-CN" className="hidden truncate text-[11px] text-slate-500 sm:block sm:text-xs">
                {theme.theme} · {theme.themeEn}
              </p>
            </div>
            <button
              type="button"
              onClick={startStudy}
              disabled={studyQueue.sentences.length === 0}
              className="flex min-h-10 min-w-[6.5rem] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              title={`${studyLabel === 'Practice' ? 'Practice' : 'Study'} ${theme.title}: due words first, then new ones`}
            >
              <Play size={14} fill="currentColor" /> <span className="tabular-nums">{studyLabel}</span>
            </button>
          </div>

          {theme.description ? (
            <p lang="zh-CN" className="mt-2 text-[11px] leading-relaxed text-slate-500 sm:text-xs">{theme.description}</p>
          ) : null}

          <div className="mt-3 hidden grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-center sm:grid">
            <div><p className="text-sm font-bold text-slate-800">{progress.masteryScore}%</p><p className="text-[10px] text-slate-400">mastery</p></div>
            <div><p className="text-sm font-bold text-slate-800">{progress.reviewed}/{progress.total}</p><p className="text-[10px] text-slate-400">reviewed</p></div>
            <div><p className="text-sm font-bold text-orange-600">{progress.due}</p><p className="text-[10px] text-slate-400">due · {progress.unreviewed} new</p></div>
          </div>

          <ReviewFilterBar
            query={query}
            onQueryChange={setQuery}
            placeholder="Search words or 中文…"
            searchLabel={`Search ${theme.title}`}
            reviewFilter={reviewFilter}
            onReviewFilterChange={setReviewFilter}
            summary={progress}
            activeChipClass={style.active}
            trailing={(
              <a
                href={theme.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-teal-50 px-3 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
              >
                <span lang="zh-CN">{theme.sourceKind === 'video' ? '小红书原视频' : '小红书原帖'}</span> <ExternalLink size={11} />
              </a>
            )}
          />
        </div>
      </header>

      {filtered.length === 0 ? (
        <EmptyFilteredList
          noun="words"
          query={scope.query}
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
          computeItemKey={wordKey}
          itemContent={renderWord}
        />
      )}
    </div>
  );
}
