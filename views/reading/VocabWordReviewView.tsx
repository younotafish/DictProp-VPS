import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, X } from 'lucide-react';
import type { ReviewRating } from '../../types';
import { useEscapeLayer } from '../../components/escapeStack';
import { swipeDirection } from '../../components/swipeDirection';
import { WordAnalysisView, REGISTER_PRESENTATION } from '../../components/WordAnalysisView';
import { SentenceSpeakerButton } from '../../components/SentenceSpeakerButton';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import type { CatalogProgressIndex } from '../../services/catalogProgress';
import { sentenceReviewState } from '../../services/sentenceReviewState';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog';

interface VocabWordReviewViewProps {
  theme: VocabTheme;
  /** The run's words, in the order it takes them (a theme's order, or its Study queue's). */
  words: readonly VocabWord[];
  initialIndex: number;
  progressIndex: CatalogProgressIndex;
  /** Rates the word shown; the caller writes it to the word's catalog progress record, seeding one if needed. */
  onRate: (word: VocabWord, rating: ReviewRating) => void;
  onClose: () => void;
}

/**
 * A themed-vocabulary word card: the picture, the word, its IPA and its Chinese on the front; the detailed
 * analysis (WordAnalysisView) on the back, where the ratings live — the sentence lesson's two pages, at a
 * word's scale. A rightward swipe goes back a page (the back's to the front, the front's out of the run), a
 * leftward one flips to the analysis, and a vertical swipe moves through the run, as in sentence review.
 * Escape does what the swipes do. It registers no app overlay: it lives inside its tab's screen, so the page
 * behind stays live, and its Escape layer (z 50) stands above the reading screens' own.
 */
export function VocabWordReviewView({
  theme, words, initialIndex, progressIndex, onRate, onClose,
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

  // The front's touches: sideways flips or leaves, vertical moves through the run. The front never scrolls,
  // so a vertical drag is a move, not a scroll; the back scrolls, and keeps only its header's back button.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const from = touchStart.current;
    touchStart.current = null;
    if (!from || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    const sideways = swipeDirection(dx, dy, 60);
    if (sideways === 'right') { onClose(); return; }
    if (sideways === 'left') { setPage('back'); return; }
    if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) goTo(clampedIndex + (dy < 0 ? 1 : -1));
  };

  if (!word) return null;
  const record = progressIndex.get(word.id);
  const state = sentenceReviewState(record?.srs, Date.now());
  const mastery = record?.srs ? Math.round(SRSAlgorithm.getMasteryLevel(record.srs).percentage) : 0;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex flex-col bg-slate-50"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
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
            <div className="flex w-[76px] justify-end">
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
            <span className="text-[11px] text-slate-400">Swipe ↑ ↓ for the next word · → for its analysis</span>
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
      />
    </>
  );
}
