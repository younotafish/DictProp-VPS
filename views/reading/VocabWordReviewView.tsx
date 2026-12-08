import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, CheckCircle2, X } from 'lucide-react';
import type { ReviewRating } from '../../types';
import { useEscapeLayer } from '../../components/escapeStack';
import { isDoubleTap, vocabWordTouchAction } from '../../components/swipeDirection';
import { WordAnalysisView, REGISTER_PRESENTATION } from '../../components/WordAnalysisView';
import { SentenceSpeakerButton } from '../../components/SentenceSpeakerButton';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import type { CatalogProgressIndex } from '../../services/catalogProgress';
import { sentenceReviewState } from '../../services/sentenceReviewState';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog';

/**
 * The front's own controls: a tap or click on one is the control's, never a card gesture. The detail views
 * share this selector from services/reviewGestures; it is spelled out here because importing that module
 * would factor the detail gesture modules into chunks of their own, over the core-graph budget (see
 * components/swipeDirection).
 */
const FRONT_CONTROL_SELECTOR = 'button, a, input, textarea, select, label, [contenteditable="true"]';

interface VocabWordReviewViewProps {
  theme: VocabTheme;
  /** The run's words, in the order it takes them (a theme's order, or its Study queue's). */
  words: readonly VocabWord[];
  initialIndex: number;
  progressIndex: CatalogProgressIndex;
  /** The catalog ids of the words favorited into the Notebook, for the card's favorite button. */
  favoriteIds: ReadonlySet<string>;
  /** Favorites the word shown into the Notebook, or takes its favorite away. */
  onToggleFavorite: (word: VocabWord) => void;
  /** Rates the word shown; the caller writes it to the word's catalog progress record, seeding one if needed. */
  onRate: (word: VocabWord, rating: ReviewRating) => void;
  onClose: () => void;
}

/**
 * A themed-vocabulary word card: the picture, the word, its IPA and its Chinese on the front; the detailed
 * analysis (WordAnalysisView) on the back, where the ratings live — the sentence lesson's two pages, at a
 * word's scale. A rightward swipe goes back a page (the front's out of the run), a leftward one flips to the
 * analysis, a sideways swipe either way on the back returns to the front, and a vertical swipe on the front
 * moves through the run, as in sentence review. A double tap or double click on the front, off its controls,
 * is Got it. Escape does what the swipes do. It registers no app overlay: it lives inside its tab's screen,
 * so the page behind stays live, and its Escape layer (z 50) stands above the reading screens' own.
 */
export function VocabWordReviewView({
  theme, words, initialIndex, progressIndex, favoriteIds, onToggleFavorite, onRate, onClose,
}: VocabWordReviewViewProps) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(initialIndex, words.length - 1)));
  const [page, setPage] = useState<'front' | 'back'>('front');
  const clampedIndex = Math.max(0, Math.min(index, words.length - 1));
  const word = words[clampedIndex];

  const goTo = useCallback((next: number) => {
    setIndex(current => {
      const target = Math.max(0, Math.min(next, words.length - 1));
      if (target !== current) setPage('front');
      return target;
    });
  }, [words.length]);

  useEscapeLayer(() => {
    if (page === 'back') setPage('front');
    else onClose();
  }, 50);

  // The arrow keys of sentence review: ←/→ flip the card's pages, ↑/↓ move through the run.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.key === 'ArrowRight') setPage('back');
      else if (event.key === 'ArrowLeft') setPage('front');
      else if (event.key === 'ArrowDown') { event.preventDefault(); goTo(clampedIndex + 1); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); goTo(clampedIndex - 1); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [clampedIndex, goTo]);

  // Got it from the front: a double tap or double click off the controls rates the word Good, by the same
  // onRate path as the back's Got it button. A touch double tap and the dblclick a browser synthesizes from
  // it both land, so one remember per word counts per gesture — the detail views' acceptRemember rule,
  // spelled out here for the same core-graph reason as FRONT_CONTROL_SELECTOR above.
  const lastRememberRef = useRef<{ id: string; at: number } | null>(null);
  const remember = useCallback(() => {
    if (!word) return;
    const now = Date.now();
    const last = lastRememberRef.current;
    if (last && last.id === word.id && now - last.at < 1500) return;
    lastRememberRef.current = { id: word.id, at: now };
    onRate(word, 'good');
  }, [word, onRate]);

  const handleFrontDoubleClick = (event: React.MouseEvent) => {
    // A double click on a control is two clicks on it, never Got it: the speaker, Close, the favorite, Prev
    // and Next and Word analysis keep their own meaning.
    if ((event.target as HTMLElement | null)?.closest(FRONT_CONTROL_SELECTOR)) return;
    // Avoid triggering when selecting text.
    if (window.getSelection()?.toString().trim()) return;
    remember();
  };

  // The front's touches (vocabWordTouchAction): sideways flips or leaves, vertical moves through the run,
  // and a still tap pairs into a double tap. The front never scrolls, so a vertical drag is a move, not a
  // scroll. A first tap has no effect of its own here, so nothing needs undoing when the second lands.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);
  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const from = touchStart.current;
    touchStart.current = null;
    if (!from || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    switch (vocabWordTouchAction(touch.clientX - from.x, touch.clientY - from.y, false)) {
      case 'close': lastTapRef.current = null; onClose(); break;
      case 'show-analysis': lastTapRef.current = null; setPage('back'); break;
      case 'next': lastTapRef.current = null; goTo(clampedIndex + 1); break;
      case 'previous': lastTapRef.current = null; goTo(clampedIndex - 1); break;
      case 'tap': {
        // Controls keep their own taps, so a tap on one neither remembers nor starts a double tap.
        const tapTarget = event.target as HTMLElement | null;
        if (tapTarget?.closest(FRONT_CONTROL_SELECTOR)) { lastTapRef.current = null; break; }
        if (isDoubleTap(lastTapRef.current, event.timeStamp, touch.clientX, touch.clientY)) {
          lastTapRef.current = null;
          remember();
        } else {
          lastTapRef.current = { at: event.timeStamp, x: touch.clientX, y: touch.clientY };
        }
        break;
      }
      default: lastTapRef.current = null;
    }
  };

  // The back's touches: a sideways swipe either way returns to the front, as on a sentence's analysis page.
  // The back scrolls vertically, and vocabWordTouchAction only takes a swipe that is mostly sideways, so a
  // vertical drag stays the page's own scroll; the header's Word button and Escape still return too.
  const backTouchStart = useRef<{ x: number; y: number } | null>(null);
  const onBackTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    backTouchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onBackTouchEnd = (event: React.TouchEvent) => {
    const from = backTouchStart.current;
    backTouchStart.current = null;
    if (!from || event.changedTouches.length !== 1) return;
    // A swipe that finishes a text selection is the selection's, not a page flip.
    if (window.getSelection()?.toString().trim()) return;
    const touch = event.changedTouches[0];
    if (vocabWordTouchAction(touch.clientX - from.x, touch.clientY - from.y, true) === 'show-front') setPage('front');
  };

  if (!word) return null;
  const record = progressIndex.get(word.id);
  const state = sentenceReviewState(record?.srs, Date.now());
  const mastery = record?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(record.srs).percentage) : 0;
  const favorite = favoriteIds.has(word.id);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex flex-col bg-slate-50"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onDoubleClick={handleFrontDoubleClick}
      >
        <header className="shrink-0 border-b border-slate-200 bg-white px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 items-center gap-1 px-1 text-sm font-semibold text-slate-600 transition-colors hover:text-indigo-600"
              title={`Back to ${theme.title}`}
            >
              <X size={18} /> Close
            </button>
            <div className="min-w-0 text-center">
              <p lang="zh-CN" className="truncate text-sm font-semibold text-slate-800">{theme.title}</p>
              <p className="text-[11px] text-slate-400">{clampedIndex + 1} / {words.length}</p>
            </div>
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => onToggleFavorite(word)}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${favorite ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
                title={favorite ? 'Favorited — find it in Notebook' : 'Favorite into Notebook'}
                aria-label={favorite ? 'Remove from favorites' : 'Favorite this word'}
                aria-pressed={favorite}
              >
                <Bookmark size={16} fill={favorite ? 'currentColor' : 'none'} />
              </button>
              {state === 'memorized' ? (
                <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                  <CheckCircle2 size={11} /> {mastery}%
                </span>
              ) : state === 'due' ? (
                <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-600">Due</span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">New</span>
              )}
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 py-6">
          <img
            src={`/${word.image}`}
            alt=""
            className="max-h-[38vh] w-auto max-w-full rounded-2xl object-contain shadow-sm ring-1 ring-slate-200"
          />
          <div className="mt-6 flex items-center gap-2">
            <h1 className="text-center text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl">{word.word}</h1>
            <SentenceSpeakerButton
              text={word.word}
              className="rounded-full p-2 hover:bg-indigo-50"
              iconSize={20}
              stopOnUnmount
            />
          </div>
          <p className="mt-3 break-words text-center font-mono text-base text-indigo-700 sm:text-lg">{word.ipa}</p>
          <p lang="zh-CN" className="mt-2 text-center text-lg text-slate-700">{word.chinese}</p>
          <span className={`mt-3 rounded-full px-2.5 py-1 text-xs font-bold ${REGISTER_PRESENTATION[word.analysis.register.level]}`} lang="zh-CN">
            {word.analysis.register.level}
          </span>
          <button
            type="button"
            onClick={() => setPage('back')}
            className="mt-8 flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition-colors hover:bg-slate-700"
          >
            Word analysis <ArrowRight size={15} />
          </button>
        </div>

        <footer className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <button
              type="button"
              onClick={() => goTo(clampedIndex - 1)}
              disabled={clampedIndex === 0}
              className="flex min-h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Prev
            </button>
            <span className="text-[11px] text-slate-400">Swipe ↑ ↓ for the next word · ← for its analysis</span>
            <button
              type="button"
              onClick={() => goTo(clampedIndex + 1)}
              disabled={clampedIndex === words.length - 1}
              className="flex min-h-10 items-center gap-1 rounded-lg px-3 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </footer>
      </div>

      <WordAnalysisView
        word={word}
        position={clampedIndex + 1}
        total={words.length}
        visible={page === 'back'}
        onBack={() => setPage('front')}
        onRate={rating => onRate(word, rating)}
        onTouchStart={onBackTouchStart}
        onTouchEnd={onBackTouchEnd}
      />
    </>
  );
}
