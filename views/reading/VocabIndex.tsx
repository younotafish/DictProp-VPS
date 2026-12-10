import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowLeft, ArrowRight, BookOpenText } from 'lucide-react';
import type { VocabTheme } from '../../services/vocabCatalog';
import { summarizeCatalogProgress, type CatalogProgressIndex } from '../../services/catalogProgress';
import { dueNewLine } from '../../services/catalogQueue';
import type { ReviewSummary } from '../../services/sentenceReviewState';
import { collectionStanding, type CatalogVisits } from '../../services/catalogPlace';
import { collectionStyle } from './realLifeStyle';
import { StandingBadge } from './catalogListParts';

const ThemeTile: React.FC<{
  theme: VocabTheme;
  progress: ReviewSummary;
  /** Opened on this device before, so a theme with no reviews yet reads Viewed rather than New. */
  visited: boolean;
  /** The theme the learner was in last: its tile is outlined. */
  last: boolean;
  onOpen: () => void;
}> = ({ theme, progress, visited, last, onOpen }) => {
  const style = collectionStyle[theme.accent];
  const Icon = style.icon;
  const reviewLine = dueNewLine(progress);
  const cover = theme.words[0]?.image;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group relative overflow-hidden rounded-3xl bg-white text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${last ? 'ring-2 ring-teal-300' : 'ring-1 ring-slate-200'}`}
    >
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        {cover && (
          <img
            src={`/${cover}`}
            alt=""
            loading="lazy"
            className="h-28 w-[3.94rem] shrink-0 rounded-xl object-cover sm:h-32 sm:w-[4.5rem]"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-2">
            <span className={`flex h-8 w-8 items-center justify-center rounded-xl ${style.soft}`}>
              <Icon size={17} />
            </span>
            <StandingBadge standing={collectionStanding(progress, visited)} />
          </div>
          <h3 lang="zh-CN" className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-slate-900 sm:text-base">{theme.title}</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 sm:text-xs">
            <span lang="zh-CN">{theme.theme}</span> · {theme.themeEn}
          </p>
          <p lang="zh-CN" className="mt-0.5 truncate text-[10px] text-slate-400">{theme.sourceLabel}</p>
          <div className="mt-auto pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-slate-400">
              <span>{progress.reviewed} reviewed</span>
              <span>{progress.masteryScore}% mastery</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-teal-500 transition-all"
                style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.reviewed / progress.total) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-end justify-between">
              <p className="text-[11px] font-semibold text-slate-500">
                <span className="text-base font-bold tabular-nums text-slate-800">{theme.words.length}</span> words
                {reviewLine.due && <span className="ml-1.5 rounded-full bg-orange-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white">{reviewLine.due}</span>}
                <span className="text-slate-400">{reviewLine.rest}</span>
              </p>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white transition-transform group-hover:translate-x-0.5">
                <ArrowRight size={14} />
              </span>
            </div>
          </div>
        </div>
      </div>
    </button>
  );
};

interface VocabIndexProps {
  /** The themes to show, with the learner's deletions already taken out (VocabView filters the catalog). */
  themes: readonly VocabTheme[];
  progressIndex: CatalogProgressIndex;
  now: number;
  /** Back to the RedNote index, whose entry card opened this section. */
  onClose: () => void;
  onOpenTheme: (themeId: string) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  /** Where the page is scrolled, kept while it's away (a theme open over it) and put back when it mounts again. */
  scrollMemory?: { current: number };
  /** This device's visits (services/catalogPlace): a theme opened but not reviewed reads Viewed, not New. */
  visits?: CatalogVisits;
  /** The theme the learner was in last, outlined on its tile. */
  lastThemeId?: string | null;
  /** The Continue card, which the host builds. */
  continueSlot?: React.ReactNode;
}

/** The themed vocabulary landing page: the Continue card, then a tile for each theme with its words' standing. */
export function VocabIndex({
  themes, progressIndex, now, onClose, onOpenTheme, onScroll, scrollMemory, visits, lastThemeId, continueSlot,
}: VocabIndexProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollMemory && scrollerRef.current) scrollerRef.current.scrollTop = scrollMemory.current;
  }, [scrollMemory]);
  const handleScroll = (event: React.UIEvent<HTMLElement>) => {
    if (scrollMemory) scrollMemory.current = event.currentTarget.scrollTop;
    onScroll(event);
  };
  const themeProgress = useMemo(
    () => new Map(themes.map(theme => [
      theme.id,
      summarizeCatalogProgress(theme.words, progressIndex, now),
    ])),
    [themes, now, progressIndex],
  );

  return (
    <div ref={scrollerRef} className="h-full min-h-0 overflow-y-auto bg-slate-50" onScroll={handleScroll}>
      <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pt-10">
        <button
          type="button"
          onClick={onClose}
          className="mb-5 flex min-h-9 items-center gap-1 px-1 text-sm font-semibold text-slate-500 transition-colors hover:text-slate-800"
        >
          <ArrowLeft size={17} /> <span lang="zh-CN">返回 RedNote</span>
        </button>
        <header className="mb-6 sm:mb-9">
          <div className="flex items-center gap-2 text-teal-600">
            <BookOpenText size={20} />
            <span lang="zh-CN" className="text-xs font-bold uppercase tracking-[0.18em]">主题词汇 · Word Topics</span>
          </div>
          <h1 lang="zh-CN" className="mt-3 max-w-2xl text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            一个主题，一组词。
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500 sm:text-base">
            Words that belong together, learned together — each opens in the same lesson as a RedNote line, with
            its picture, its sound and its full analysis.
          </p>
        </header>

        {continueSlot}

        {themes.length === 0 ? (
          <p lang="zh-CN" className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            这里还没有主题。
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
            {themes.map(theme => (
              <ThemeTile
                key={theme.id}
                theme={theme}
                progress={themeProgress.get(theme.id)!}
                visited={!!visits?.[theme.id]}
                last={theme.id === lastThemeId}
                onOpen={() => onOpenTheme(theme.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
