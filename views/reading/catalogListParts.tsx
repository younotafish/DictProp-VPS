import React from 'react';
import { ArrowRight, Check, CheckCircle2, Footprints, Play, Search, Trash2, X } from 'lucide-react';
import type { SentenceReviewFilter } from '../../services/sentenceOrdering';
import { REVIEW_FILTER_LABELS, type ReviewSummary, type SentenceReviewState } from '../../services/sentenceReviewState';
import type { CollectionStanding } from '../../services/catalogPlace';

// The pieces RedNote Scenes' episode lists and the themed Vocabulary's theme lists share: a row's review
// pill and its action buttons, a tile's standing badge, the Continue card that picks up where the learner
// left off, and the list's search box with its review chips.

/** Every state's pill has one width, so a row's pill doesn't change size when its state changes. */
const STATE_PILL = 'flex min-w-[4.5rem] shrink-0 items-center justify-center rounded-full px-2 py-0.5 text-[10px]';

/** Where a row stands in review: memorized (with its mastery), due, or new. */
export const ReviewStatePill: React.FC<{ state: SentenceReviewState; masteryPercent: number }> = ({ state, masteryPercent }) => {
  if (state === 'memorized') {
    return (
      <span className={`${STATE_PILL} gap-1 bg-emerald-50 font-bold text-emerald-700`}>
        <CheckCircle2 size={11} /> {masteryPercent}%
      </span>
    );
  }
  if (state === 'due') return <span className={`${STATE_PILL} bg-orange-50 font-bold text-orange-600`}>{REVIEW_FILTER_LABELS.due}</span>;
  return <span className={`${STATE_PILL} bg-slate-100 font-semibold text-slate-500`}>{REVIEW_FILTER_LABELS.unreviewed}</span>;
};

/**
 * A row's small icon button. Its click never reaches the row (which opens the lesson or card), and the second
 * click of a double click is dropped, so a double tap is one press.
 */
export const RowIconButton: React.FC<{
  label: string;
  title: string;
  onPress: () => void;
  tone?: 'neutral' | 'danger';
  pressed?: boolean;
  children: React.ReactNode;
}> = ({ label, title, onPress, tone = 'neutral', pressed, children }) => (
  <button
    type="button"
    onClick={event => {
      event.stopPropagation();
      if (event.detail > 1) return;
      onPress();
    }}
    className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
      tone === 'danger'
        ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
        : pressed ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600'
    }`}
    title={title}
    aria-label={label}
    aria-pressed={pressed}
  >
    {children}
  </button>
);

/** A row's Reviewed: records a Good review without opening the line. Hidden once the line is memorized. */
export const MarkReviewedButton: React.FC<{ onPress: () => void }> = ({ onPress }) => (
  <button
    type="button"
    onClick={event => {
      event.stopPropagation();
      if (event.detail > 1) return;
      onPress();
    }}
    className="flex min-h-8 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
    title="Mark as reviewed (counts as Got it)"
  >
    <Check size={12} /> Got it
  </button>
);

/** A row's Delete icon, danger-toned; the undo pill brings the line back. */
export const RowDeleteButton: React.FC<{ noun: string; onPress: () => void }> = ({ noun, onPress }) => (
  <RowIconButton label={`Delete this ${noun}`} title={`Delete this ${noun} — Undo brings it back`} tone="danger" onPress={onPress}>
    <Trash2 size={15} />
  </RowIconButton>
);

const STANDING_BADGE: Record<CollectionStanding, { label: string; className: string }> = {
  new: { label: 'New', className: 'bg-sky-50 text-sky-700' },
  viewed: { label: 'Viewed', className: 'bg-slate-100 text-slate-500' },
  started: { label: 'In progress', className: 'bg-amber-50 text-amber-700' },
  due: { label: 'Review due', className: 'bg-orange-50 text-orange-700' },
  done: { label: 'Done', className: 'bg-emerald-50 text-emerald-700' },
};

/** A tile's standing: never opened, opened, partly reviewed, or every line reviewed. */
export const StandingBadge: React.FC<{ standing: CollectionStanding }> = ({ standing }) => {
  const { label, className } = STANDING_BADGE[standing];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${className}`}>
      {standing === 'done' && <CheckCircle2 size={10} />}
      {label}
    </span>
  );
};

/** How long ago `at` was, in words a glance reads: 'just now', '5 min ago', '3 h ago', 'yesterday', '4 days ago'. */
export function agoLabel(at: number, now: number): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/**
 * The Continue card at the top of a catalog's landing page: the collection the learner was in last, how far
 * they got, and two ways back in — the card opens the collection's list at their place, its button resumes
 * the lesson at the next line to review.
 */
export const ContinueCard: React.FC<{
  eyebrow: string;
  title: string;
  subtitle?: string;
  image?: string;
  /** Episode pictures are portrait poster crops; Word Topics photos are 16:9. */
  imageShape?: 'portrait' | 'landscape';
  summary: ReviewSummary;
  lastActiveAt: number;
  now: number;
  /** The line the button resumes at: its position in the collection, for the button's label. */
  resumePosition: number | null;
  resumeLabel: string;
  onOpen: () => void;
  onResume: () => void;
  /** The collection to go on to once this one has nothing left to review: it takes the card's main button. */
  next?: { title: string; onOpen: () => void };
}> = ({ eyebrow, title, subtitle, image, imageShape = 'portrait', summary, lastActiveAt, now, resumePosition, resumeLabel, onOpen, onResume, next }) => {
  const percent = summary.total === 0 ? 0 : Math.round((summary.reviewed / summary.total) * 100);
  return (
    <section className="mb-6 overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200">
      <div className="flex gap-3 p-3 sm:gap-4 sm:p-4">
        {image && (
          <button type="button" onClick={onOpen} className="shrink-0" tabIndex={-1} aria-hidden>
            <img
              src={`/${image}`}
              alt=""
              className={`rounded-xl object-cover ${imageShape === 'landscape' ? 'h-[3.94rem] w-28 sm:h-[4.5rem] sm:w-32' : 'h-24 w-[3.375rem] sm:h-28 sm:w-[3.94rem]'}`}
            />
          </button>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-600">
            <Footprints size={12} /> {eyebrow} · <span className="font-semibold normal-case tracking-normal text-slate-400">{agoLabel(lastActiveAt, now)}</span>
          </p>
          <button type="button" onClick={onOpen} className="mt-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md">
            <h2 lang="zh-CN" className="line-clamp-2 text-base font-bold leading-snug text-slate-900 sm:text-lg">{title}</h2>
            {subtitle && <p lang="zh-CN" className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>}
          </button>
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${percent}%` }} />
            </div>
            <span className="shrink-0 text-[11px] font-semibold tabular-nums text-slate-500">{summary.reviewed}/{summary.total}</span>
          </div>
          <div className="mt-auto flex items-center gap-2 pt-3">
            {next ? (
              <button
                type="button"
                onClick={next.onOpen}
                className="flex min-h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-sm font-bold text-white transition-colors hover:bg-slate-700 sm:flex-none"
                title={`Next: ${next.title}`}
              >
                <span className="truncate">Next episode</span> <ArrowRight size={14} className="shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onResume}
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 text-sm font-bold text-white transition-colors hover:bg-slate-700 sm:flex-none"
              >
                <Play size={14} fill="currentColor" /> {resumeLabel}{resumePosition !== null ? ` · #${resumePosition}` : ''}
              </button>
            )}
            <button
              type="button"
              onClick={next ? onResume : onOpen}
              className="flex min-h-10 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100"
            >
              {next ? <><Play size={13} fill="currentColor" /> {resumeLabel}</> : <>List <ArrowRight size={14} /></>}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

/** The list's search box and its review chips, with their counts. */
export const ReviewFilterBar: React.FC<{
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  searchLabel: string;
  reviewFilter: SentenceReviewFilter;
  onReviewFilterChange: (filter: SentenceReviewFilter) => void;
  summary: ReviewSummary;
  activeChipClass: string;
  /** Anything to end the chips row with (the source link). */
  trailing?: React.ReactNode;
}> = ({ query, onQueryChange, placeholder, searchLabel, reviewFilter, onReviewFilterChange, summary, activeChipClass, trailing }) => (
  <>
    <div className="relative mt-3">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        value={query}
        onChange={event => onQueryChange(event.target.value)}
        placeholder={placeholder}
        aria-label={searchLabel}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-9 text-sm text-slate-700 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white"
        autoComplete="off"
        autoCapitalize="off"
      />
      {query && (
        <button
          type="button"
          onClick={() => onQueryChange('')}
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
        ['all', summary.total],
        ['unreviewed', summary.unreviewed],
        ['due', summary.due],
        ['memorized', summary.memorized],
      ] as [SentenceReviewFilter, number][]).map(([key, count]) => (
        <button
          type="button"
          key={key}
          onClick={() => onReviewFilterChange(key)}
          aria-pressed={reviewFilter === key}
          className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-semibold transition-colors ${reviewFilter === key ? activeChipClass : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
        >
          {REVIEW_FILTER_LABELS[key]} <span className={reviewFilter === key ? 'text-white/70' : 'text-slate-400'}>{count}</span>
        </button>
      ))}
      {trailing}
    </div>
  </>
);

/** What an empty filtered list says, with the ways out of it. */
export const EmptyFilteredList: React.FC<{
  noun: string;
  query: string;
  reviewFilter: SentenceReviewFilter;
  onClearQuery: () => void;
  onShowAll: () => void;
}> = ({ noun, query, reviewFilter, onClearQuery, onShowAll }) => {
  const scope = ['No', reviewFilter === 'all' ? '' : REVIEW_FILTER_LABELS[reviewFilter].toLowerCase(), noun].filter(Boolean).join(' ');
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 pb-24 text-center">
      <Search size={42} className="mb-3 text-slate-200" />
      <p className="text-sm font-medium text-slate-500">{query ? `${scope} match “${query}”` : scope}</p>
      <div className="mt-1 flex gap-4">
        {query && (
          <button type="button" onClick={onClearQuery} className="min-h-8 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
            Clear search
          </button>
        )}
        {reviewFilter !== 'all' && (
          <button type="button" onClick={onShowAll} className="min-h-8 text-xs font-semibold text-indigo-600 hover:text-indigo-700">
            Show all {noun}
          </button>
        )}
      </div>
    </div>
  );
};
