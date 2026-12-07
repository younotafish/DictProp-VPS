import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ArrowRight, BookOpenText, Clapperboard, Sparkles } from 'lucide-react';
import { REDNOTE_COLLECTIONS, REDNOTE_SOURCE_GROUPS, type RedNoteCollection } from '../../services/rednoteCatalog';
import { summarizeCatalogProgress, type CatalogProgressIndex } from '../../services/catalogProgress';
import { dueNewLine } from '../../services/catalogQueue';
import type { ReviewSummary } from '../../services/sentenceReviewState';
import { collectionStyle } from './realLifeStyle';

const CollectionTile: React.FC<{
  collection: RedNoteCollection;
  progress: ReviewSummary;
  onOpen: () => void;
}> = ({ collection, progress, onOpen }) => {
  const style = collectionStyle[collection.accent];
  const Icon = style.icon;
  const reviewLine = dueNewLine(progress);
  const firstFrame = collection.sentences[0]?.image;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative overflow-hidden rounded-3xl bg-white text-left shadow-sm ring-1 ring-slate-200 transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        {firstFrame && (
          <img
            src={`/${firstFrame}`}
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
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {collection.level}
            </span>
          </div>
          <h3 className="mt-2 line-clamp-2 text-sm font-bold leading-snug text-slate-900 sm:text-base">{collection.title}</h3>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 sm:text-xs">{collection.description}</p>
          <div className="mt-auto pt-3">
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-slate-400">
              <span>{progress.reviewed} reviewed</span>
              <span>{progress.masteryScore}% mastery</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{ width: `${progress.total === 0 ? 0 : Math.round((progress.reviewed / progress.total) * 100)}%` }}
              />
            </div>
            <div className="mt-2 flex items-end justify-between">
              <p className="text-[11px] font-semibold text-slate-500">
                <span className="text-base font-bold tabular-nums text-slate-800">{collection.sentences.length}</span> sentences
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

/** What the vocabulary entry card says: how many themes and words wait there, and how many words are due. */
export interface VocabEntrySummary {
  themes: number;
  words: number;
  due: number;
  fresh: number;
}

interface RedNoteIndexProps {
  progressIndex: CatalogProgressIndex;
  now: number;
  onOpenCollection: (collectionId: string) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  /** Where the page is scrolled, kept while it's away (an episode open over it) and put back when it mounts again. */
  scrollMemory?: { current: number };
  /**
   * The themed-vocabulary section's entry, or null while it has no themes. The section lives behind this card
   * rather than in a bottom tab of its own: the bar's six tabs are flex-1 with nowrap labels, and a seventh
   * would leave each about 53 px on a 390 px phone — less than the longest label (SENTENCES, ~66 px at its
   * 10 px bold uppercase) needs, so the labels would overflow their slots.
   */
  vocabEntry?: VocabEntrySummary | null;
  onOpenVocab?: () => void;
}

/** The RedNote Scenes landing page: an episode tile for each collection, grouped by its RedNote source. */
export function RedNoteIndex({ progressIndex, now, onOpenCollection, onScroll, scrollMemory, vocabEntry, onOpenVocab }: RedNoteIndexProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scrollMemory && scrollerRef.current) scrollerRef.current.scrollTop = scrollMemory.current;
  }, [scrollMemory]);
  const handleScroll = (event: React.UIEvent<HTMLElement>) => {
    if (scrollMemory) scrollMemory.current = event.currentTarget.scrollTop;
    onScroll(event);
  };
  const collectionProgress = useMemo(
    () => new Map(REDNOTE_COLLECTIONS.map(collection => [
      collection.id,
      summarizeCatalogProgress(collection.sentences, progressIndex, now),
    ])),
    [now, progressIndex],
  );

  return (
    <div ref={scrollerRef} className="h-full min-h-0 overflow-y-auto bg-slate-50" onScroll={handleScroll}>
      <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 sm:pt-10">
        <header className="mb-6 sm:mb-9">
          <div className="flex items-center gap-2 text-rose-600">
            <Clapperboard size={20} />
            <span className="text-xs font-bold uppercase tracking-[0.18em]">RedNote Scenes</span>
          </div>
          <h1 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">
            Real scenes from RedNote, line by line.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-500 sm:text-base">
            <span lang="zh-CN">小红书真人场景英语</span> — every episode is a set of sentence cards: the real frame on the
            left, the complete sentence and its IPA on the right, and the full analysis on the back of the card.
          </p>
        </header>

        {vocabEntry && onOpenVocab && (
          <button
            type="button"
            onClick={onOpenVocab}
            className="group mb-8 flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 p-4 text-left text-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 sm:p-5"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              <BookOpenText size={22} />
            </span>
            <span className="min-w-0 flex-1">
              <span lang="zh-CN" className="block text-base font-bold leading-snug sm:text-lg">主题词汇 · Word Topics</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-white/80">
                {vocabEntry.themes} themes · {vocabEntry.words} words
                {vocabEntry.due > 0 && <span> · {vocabEntry.due} due</span>}
                {vocabEntry.due === 0 && vocabEntry.fresh > 0 && <span> · {vocabEntry.fresh} new</span>}
              </span>
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 transition-transform group-hover:translate-x-0.5">
              <ArrowRight size={16} />
            </span>
          </button>
        )}

        {REDNOTE_SOURCE_GROUPS.map(group => {
          const collections = REDNOTE_COLLECTIONS.filter(collection => collection.source === group.source);
          if (collections.length === 0) return null;
          return (
            <section key={group.source} className="mb-8">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} className="text-amber-500" />
                  <h2 lang="zh-CN" className="text-sm font-bold text-slate-800">{group.label}</h2>
                </div>
                <span className="text-xs font-medium text-slate-400">{collections.length} episodes</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                {collections.map(collection => (
                  <CollectionTile
                    key={collection.id}
                    collection={collection}
                    progress={collectionProgress.get(collection.id)!}
                    onOpen={() => onOpenCollection(collection.id)}
                  />
                ))}
              </div>
            </section>
          );
        })}

        {REDNOTE_COLLECTIONS.length === 0 && (
          <p className="rounded-2xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
            No episodes yet — they land here as their catalog fragments are merged.
          </p>
        )}
      </div>
    </div>
  );
}
