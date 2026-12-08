import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Check, CheckCircle2, ExternalLink, Play } from 'lucide-react';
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
import { REVIEW_FILTER_LABELS, sentenceReviewState, type SentenceReviewState } from '../../services/sentenceReviewState';
import { useLatest } from '../../hooks/useStableValue';
import { useListClock } from '../../hooks/useNow';
import { collectionStyle } from './realLifeStyle';
import { createSpeechSlot } from './speechSlot';
import { useReadingEscape } from './useReadingEscape';
import { useEdgeSwipeBack } from './useEdgeSwipeBack';

const wordKey = (_index: number, word: VocabWord) => word.id;
const listComponents = { Footer: () => <div className="h-[calc(6rem+env(safe-area-inset-bottom))]" /> };
/** Every state's pill has one width, so a row's pill doesn't change size when its state changes. */
const STATE_PILL = 'flex min-w-[4.5rem] shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[10px]';

interface VocabWordRowProps {
  word: VocabWord;
  /** Favorited into the Notebook: the row's bookmark is filled. */
  favorite: boolean;
  /** Where the word stands in review, at the list's clock: its pill, and Reviewed until it's memorized. */
  state: SentenceReviewState;
  masteryPercent: number;
  onOpen: (word: VocabWord) => void;
  /** Reviewed: records a review of the word. The list guards it, so one press reviews one row. */
  onMarkReviewed: (word: VocabWord) => void;
  /** Favorites the word into the Notebook, or takes its favorite away. */
  onToggleFavorite: (word: VocabWord) => void;
  /** Hears each read the row's speaker starts. The list keeps it, since the read goes on when the row scrolls away. */
  onPlaybackStart: (handle: SpeakHandle) => void;
}

/**
 * One word of a theme, as its card's front: the picture on the left, the word big with its IPA, its Chinese
 * and its register on the right. Opening it opens the word card, whose back is its WordAnalysisView.
 */
export const VocabWordRow = React.memo(function VocabWordRow({
  word, favorite, state, masteryPercent, onOpen, onMarkReviewed, onToggleFavorite, onPlaybackStart,
}: VocabWordRowProps) {
  return (
    <div className="mx-auto w-full max-w-5xl px-3 pt-2 sm:px-4">
      <article
        role="button"
        tabIndex={0}
        onClick={() => onOpen(word)}
        onKeyDown={activateOnEnterOrSpace(() => onOpen(word))}
        className="group cursor-pointer rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition-all hover:border-indigo-200 hover:shadow-md sm:p-3.5"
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
            <p className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">{word.word}</p>
            <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed text-indigo-700 sm:text-xs">{word.ipa}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span lang="zh-CN" className="text-sm text-slate-700">{word.chinese}</span>
              <span lang="zh-CN" className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${REGISTER_PRESENTATION[word.analysis.register.level]}`}>
                {word.analysis.register.level}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-2">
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
                      onMarkReviewed(word);
                    }}
                    className="flex min-h-8 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
                    title="Mark as reviewed"
                  >
                    <Check size={12} /> Reviewed
                  </button>
                )}
                <SentenceSpeakerButton
                  text={word.word}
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
                    onToggleFavorite(word);
                  }}
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${favorite ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600'}`}
                  title={favorite ? 'Favorited — find it in Notebook' : 'Favorite into Notebook'}
                  aria-label={favorite ? 'Remove from favorites' : 'Favorite this word'}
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

interface VocabThemeScreenProps {
  theme: VocabTheme;
  progressIndex: CatalogProgressIndex;
  /** The learner's vocab favorites, by catalog word id (vocabFavorites.ts), from the Notebook's items. */
  favorites: ReadonlyMap<string, StoredItem>;
  onClose: () => void;
  /** Opens the word card over the theme: the run's words and where it starts. */
  onOpenReview: (words: readonly VocabWord[], index: number) => void;
  /** Favorites a word into the Notebook, or takes its favorite away. */
  onToggleVocabFavorite: (word: VocabWord) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
}

/**
 * A theme's words in catalog order, and Study for the theme. Its parent mounts it afresh for each theme
 * opened, counting what's due from the time it opened (useListClock, as the catalog lists do).
 */
export function VocabThemeScreen({
  theme, progressIndex, favorites, onClose, onOpenReview, onToggleVocabFavorite, onUpdateSRS, onScroll,
}: VocabThemeScreenProps) {
  const { now, noteOpened } = useListClock(theme.id);

  useReadingEscape(onClose);
  const edgeSwipeBack = useEdgeSwipeBack(onClose);

  const progress = useMemo(
    () => summarizeCatalogProgress(theme.words, progressIndex, now),
    [theme, now, progressIndex],
  );

  // Study takes the whole theme: due reviews first, then new words (buildCatalogQueue).
  const studyQueue = useMemo(
    () => buildCatalogQueue(theme.words, progressIndex, now),
    [theme, progressIndex, now],
  );
  const studyLabel = studyButtonLabel(studyQueue);

  const openReview = (words: readonly VocabWord[], index: number) => {
    onOpenReview(words, index);
    noteOpened();
  };
  const startStudy = () => openReview(studyQueue.sentences, 0);

  const latest = useLatest({ words: theme.words, openReview });
  const openFromList = useCallback((word: VocabWord) => {
    const { words, openReview } = latest.current;
    openReview(words, words.indexOf(word));
  }, [latest]);
  // One Reviewed per press across the list, as on the catalog lists (their 0.5 s guard).
  const lastListReviewAt = useRef(-Infinity);
  const markReviewed = useCallback((word: VocabWord) => {
    if (!acceptListReview(lastListReviewAt, Date.now())) return;
    void onUpdateSRS(catalogProgressItemId('vocab', word.id), 'good', { seedItem: createVocabProgressItem(word) });
  }, [onUpdateSRS]);
  // A read from a row's speaker plays on when its row goes (Virtuoso unmounts scrolled-out rows): the screen
  // keeps the read, and stops it when the theme closes or the tab is left.
  const [speech] = useState(createSpeechSlot);
  useEffect(() => () => speech.stop(), [speech]);
  const toggleFavorite = useCallback((word: VocabWord) => {
    onToggleVocabFavorite(word);
  }, [onToggleVocabFavorite]);
  const renderWord = useCallback((_index: number, word: VocabWord) => {
    const progressItem = progressIndex.get(word.id);
    const state = sentenceReviewState(progressItem?.srs, now);
    return (
      <VocabWordRow
        word={word}
        favorite={favorites.has(word.id)}
        state={state}
        masteryPercent={progressItem?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(progressItem.srs).percentage) : 0}
        onOpen={openFromList}
        onMarkReviewed={markReviewed}
        onToggleFavorite={toggleFavorite}
        onPlaybackStart={speech.remember}
      />
    );
  }, [now, progressIndex, favorites, openFromList, markReviewed, toggleFavorite, speech]);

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
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${style.soft}`}>
              <ThemeIcon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <h1 lang="zh-CN" className="truncate text-base font-bold text-slate-900 sm:text-lg">{theme.title}</h1>
                <span className="shrink-0 text-xs font-medium text-slate-400">{theme.words.length}</span>
              </div>
              <p lang="zh-CN" className="truncate text-[11px] text-slate-500 sm:text-xs">
                {theme.theme} · {theme.themeEn}
              </p>
            </div>
            <button
              type="button"
              onClick={startStudy}
              disabled={studyQueue.sentences.length === 0}
              className="flex min-h-10 min-w-[6.5rem] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              title={`${studyLabel === 'Practice' ? 'Practice' : 'Study'} ${theme.title}`}
            >
              <Play size={14} fill="currentColor" /> <span className="tabular-nums">{studyLabel}</span>
            </button>
          </div>

          <div className="mt-3 hidden grid-cols-3 gap-2 rounded-xl bg-slate-50 px-3 py-2 text-center sm:grid">
            <div><p className="text-sm font-bold text-slate-800">{progress.masteryScore}%</p><p className="text-[10px] text-slate-400">mastery</p></div>
            <div><p className="text-sm font-bold text-slate-800">{progress.reviewed}/{progress.total}</p><p className="text-[10px] text-slate-400">reviewed</p></div>
            <div><p className="text-sm font-bold text-orange-600">{progress.due}</p><p className="text-[10px] text-slate-400">due · {progress.unreviewed} new</p></div>
          </div>

          <div className="mt-2 flex items-center gap-2">
            <p lang="zh-CN" className="truncate text-[11px] text-slate-400">{theme.sourceLabel}</p>
            <a
              href={theme.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full bg-teal-50 px-3 text-xs font-semibold text-teal-700 transition-colors hover:bg-teal-100"
            >
              <span lang="zh-CN">{theme.sourceKind === 'video' ? '小红书原视频' : '小红书原帖'}</span> <ExternalLink size={11} />
            </a>
          </div>
        </div>
      </header>

      <Virtuoso
        className="min-h-0 flex-1"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        data={theme.words}
        overscan={400}
        onScroll={onScroll}
        components={listComponents}
        computeItemKey={wordKey}
        itemContent={renderWord}
      />
    </div>
  );
}
