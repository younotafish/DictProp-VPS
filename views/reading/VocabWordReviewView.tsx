import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Bookmark, CheckCircle2, Sparkles, Trash2, Volume2, X } from 'lucide-react';
import type { ReviewRating } from '../../types';
import { useEscapeLayer } from '../../components/escapeStack';
import { vocabWordTouchAction } from '../../components/swipeDirection';
import { WordAnalysisView, REGISTER_PRESENTATION } from '../../components/WordAnalysisView';
import {
  getPlaybackProgress, getPlaybackState, pauseCurrent, prefetchTTS, resumeCurrent, speakNatural, speakWord,
  stopCurrent, type SpeakHandle,
} from '../../services/neuralTts';
import { toggleActionFor } from '../../services/audio/playbackToggle';
import { SRSAlgorithm } from '../../services/srsAlgorithm';
import { acceptDestructive } from '../../services/actionGuards';
import { noteCatalogLineShown } from '../../services/catalogPlace';
import type { CatalogProgressIndex } from '../../services/catalogProgress';
import { sentenceReviewState } from '../../services/sentenceReviewState';
import type { VocabTheme, VocabWord } from '../../services/vocabCatalog';
import {
  vocabPronounceOnChange, vocabStillTapOutcome, vocabWordExamples, vocabZoneTapEffect,
  vocabZoneText, type VocabZoneTapEffect,
} from './vocabWordReading';

/**
 * The front's own controls: a tap or click on one is the control's, never a card gesture. The detail views
 * share this selector from services/reviewGestures; it is spelled out here because importing that module
 * would factor the detail gesture modules into chunks of their own, over the core-graph budget (see
 * components/swipeDirection). The same reason keeps this view off the card views' keyboard and wheel hooks
 * (hooks/useKeyboardNavigation, components/keyboardTarget): importing them here splits a shared icon chunk
 * out of the graph, so their few rules are spelled out below where they're used.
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
  /** The catalog ids of the words whose first example is favorited into the Sentences tab, for the back's toggle. */
  exampleFavoriteIds: ReadonlySet<string>;
  /** Favorites the word shown's first example into the Sentences tab, or takes that favorite away. */
  onToggleExampleFavorite: (word: VocabWord) => void;
  /** Rates the word shown; the caller writes it to the word's catalog progress record, seeding one if needed. */
  onRate: (word: VocabWord, rating: ReviewRating) => void;
  /** Deletes the word shown from the learner's theme; the caller takes it out of `words`, and the undo pill offers it back. */
  onDelete?: (word: VocabWord) => void;
  onClose: () => void;
}

/** What the confirmation after a rating says, by the rating. */
const RATED_LABEL: Record<ReviewRating, string> = {
  again: 'Again — it comes back soon',
  hard: 'Hard',
  good: 'Remembered!',
  easy: 'Easy!',
};

/** When a review scheduled `nextReview` comes back, from `now`, in words: 'in 10 min', 'in 5 h', 'tomorrow', 'in 4 days'. */
export function nextReviewLabel(nextReview: number, now: number): string {
  const minutes = Math.max(1, Math.round((nextReview - now) / 60_000));
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'tomorrow';
  if (days < 45) return `in ${days} days`;
  return `in ${Math.round(days / 30)} months`;
}

/**
 * A themed-vocabulary word card: the picture, the word, its IPA and its Chinese on the front; the detailed
 * analysis (WordAnalysisView) on the back, where the ratings live — the sentence lesson's two pages, at a
 * word's scale. Its gestures and its reading are the native word card's (views/detail's WordDetailView):
 * the word is said as each card shows and on a swipe left (the card's single meaning answers the meaning
 * swipe by saying the word, in the system voice, as there), a swipe right leaves, long vertical swipes move
 * through the run, a short pull down passes (that card's header reveal; this header is always up), and a
 * still tap in the top half's two eyes-free bands reads the examples, the top quarter the first and the
 * second quarter the second. A double tap or double click off the controls is Got it, and a double tap
 * first undoes what its first tap did to playback. The keys are the word card's too: → says the word, ↑/↓
 * move, P says the word, E reads the examples in turn, R is Got it, S favorites the word into the Notebook,
 * Cmd/Ctrl+1–4 read an example, and Space pauses or resumes what's playing. Escape steps back a page, then
 * out. It registers no app overlay: it lives inside its tab's screen, so the page behind stays live, and
 * its Escape layer (z 50) stands above the reading screens' own.
 */
export function VocabWordReviewView({
  theme, words, initialIndex, progressIndex, favoriteIds, onToggleFavorite, exampleFavoriteIds, onToggleExampleFavorite, onRate,
  onDelete, onClose,
}: VocabWordReviewViewProps) {
  const [index, setIndex] = useState(() => Math.max(0, Math.min(initialIndex, words.length - 1)));
  const [page, setPage] = useState<'front' | 'back'>('front');
  const clampedIndex = Math.max(0, Math.min(index, words.length - 1));
  const word = words[clampedIndex];
  const rootRef = useRef<HTMLDivElement>(null);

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

  // Got it: a double tap or double click off the controls rates the word Good, by the same onRate path as
  // the back's Got it button. A touch double tap and the dblclick a browser synthesizes from it both land,
  // so one remember per word counts per gesture — the detail views' acceptRemember rule, spelled out here
  // for the same core-graph reason as FRONT_CONTROL_SELECTOR above.
  const lastRememberRef = useRef<{ id: string; at: number } | null>(null);
  // The confirmation a rating shows for 1.6 s — the native card's "Remembered!" — with when the word comes
  // back, read from its record once the review has landed in it.
  const [rated, setRated] = useState<{ wordId: string; rating: ReviewRating; at: number } | null>(null);
  useEffect(() => {
    if (!rated) return;
    const timer = setTimeout(() => setRated(null), 1600);
    return () => clearTimeout(timer);
  }, [rated]);
  const rate = useCallback((target: VocabWord, rating: ReviewRating) => {
    onRate(target, rating);
    setRated({ wordId: target.id, rating, at: Date.now() });
  }, [onRate]);
  const remember = useCallback(() => {
    if (!word) return;
    const now = Date.now();
    const last = lastRememberRef.current;
    if (last && last.id === word.id && now - last.at < 1500) return;
    lastRememberRef.current = { id: word.id, at: now };
    rate(word, 'good');
  }, [word, rate]);
  // A rating on the analysis page is the card's verdict: it confirms, and the run moves on to the next word's
  // front (the last word stays, its confirmation showing).
  const rateFromAnalysis = useCallback((rating: ReviewRating) => {
    if (!word) return;
    rate(word, rating);
    if (clampedIndex < words.length - 1) goTo(clampedIndex + 1);
    else setPage('front');
  }, [word, rate, clampedIndex, words.length, goTo]);

  // Each word shown is where its theme picks up next time (services/catalogPlace).
  useEffect(() => {
    if (word) noteCatalogLineShown('vocab', word.themeId, word.id);
  }, [word]);

  // The header's Delete, under the destructive guard: one deletion per press, so a double tap can't also take
  // the word that slides into the deleted one's place.
  const lastDeleteAtRef = useRef(-Infinity);
  const deleteShown = () => {
    if (!word || !onDelete || !acceptDestructive(lastDeleteAtRef, performance.now())) return;
    onDelete(word);
  };

  // Say the word as each card shows, once per word, after the move settles — the native card's rule
  // (pronounceOnCardChange, spelled out in vocabWordReading). A card left within the delay isn't counted
  // as said. The word goes by the system voice (speakWord), as every word pronunciation there does.
  const pronouncedWordRef = useRef<string | null>(null);
  useEffect(() => {
    if (!word) return;
    if (vocabPronounceOnChange(word.id, pronouncedWordRef.current) === 'skip') return;
    const timer = setTimeout(() => {
      pronouncedWordRef.current = word.id;
      speakWord(word.word);
    }, 100);
    return () => clearTimeout(timer);
  }, [word]);

  // Stop any playback when the view closes, as the word card does.
  useEffect(() => () => { stopCurrent(); }, []);

  // Warm the TTS cache for this word's examples and its neighbours', so a band tap or E plays at once (the
  // word itself uses the system voice, so it needs no warming) — the word card's prefetch, at this run's
  // scale.
  useEffect(() => {
    const sentences = [words[clampedIndex - 1], word, words[clampedIndex + 1]]
      .flatMap(w => (w ? vocabWordExamples(w) : []));
    if (sentences.length) prefetchTTS(sentences);
  }, [words, clampedIndex, word]);

  // One example sentence, read or toggled: the same clip playing pauses, paused resumes, almost done
  // restarts from the top, and anything else starts fresh — useExampleSpeech's toggleSpeak rule, on the
  // shared playback state, so the back's speaker buttons stay in sync with it.
  const toggleSpeak = useCallback((sentence: string) => {
    if (!sentence) return;
    switch (toggleActionFor(getPlaybackState(), sentence, getPlaybackProgress(), { onLoading: 'ignore', restartNearEnd: true })) {
      case 'ignore': case 'cancel': return; // already starting this very sentence
      case 'resume': resumeCurrent(); return;
      case 'pause': pauseCurrent(); return; // mid-clip; almost done restarts from the top instead
      case 'restart': case 'start': break;
    }
    speakNatural(sentence, { allowDownload: true });
  }, []);

  // E: read the word's examples in turn, with a short breath between; when one of them is the clip already
  // active, pause it, resume it, leave it loading, or once it is nearly over start the run again — the
  // native card's readInTurnOrToggle rule.
  const readExamples = useCallback(() => {
    if (!word) return;
    const sentences = vocabWordExamples(word);
    if (!sentences.length) return;
    const pb = getPlaybackState();
    if (pb.text && sentences.includes(pb.text)) {
      switch (toggleActionFor(pb, pb.text, getPlaybackProgress(), { onLoading: 'ignore', restartNearEnd: true })) {
        case 'pause': pauseCurrent(); return;
        case 'resume': resumeCurrent(); return;
        case 'ignore': case 'cancel': return; // still loading
        case 'restart': case 'start': break; // nearly over: the run starts again from the first sentence
      }
    }
    let idx = 0;
    let handle: SpeakHandle | undefined;
    const playNext = () => {
      if (idx >= sentences.length) return;
      if (handle && !handle.isActive()) return; // superseded by other speech / navigation → stop the chain
      const s = sentences[idx++];
      handle = speakNatural(s, {
        allowDownload: true,
        onEnd: () => setTimeout(playNext, 400), // small breath between the two sentences
        onError: () => setTimeout(playNext, 400),
      });
    };
    playNext();
  }, [word]);

  // Cmd/Ctrl+1–4: read the corresponding example (a word has two; the rest have nothing to read).
  const speakExampleAt = useCallback((exampleIndex: number) => {
    if (!word) return;
    toggleSpeak(vocabWordExamples(word)[exampleIndex] ?? '');
  }, [word, toggleSpeak]);

  // S and Cmd/Ctrl+S favorite the word into the Notebook; like the word card's save, they never unfavorite
  // (the header's bookmark is the toggle).
  const saveFavorite = useCallback(() => {
    if (word && !favoriteIds.has(word.id)) onToggleFavorite(word);
  }, [word, favoriteIds, onToggleFavorite]);

  // The word card's keys (handleNavKey's arrows and handleWordKey's letters, at this card's scale): → is
  // the next meaning, which on a single-meaning card says the word; ← is the previous meaning, which this
  // card hasn't got — on the analysis it steps back to the front instead, as its own Word button does. ↑/↓
  // move through the run. P says the word, E reads the examples, R is Got it, S favorites, Space pauses or
  // resumes what's playing (there is no slideshow or example auto-play here for it to start or stop), and
  // Cmd/Ctrl+1–4 read an example. Shift+R has nothing to reset — a catalog word's progress has no reset
  // path — and H nothing to reveal, the header being always up, so both are left alone. The guards are the
  // shared ones (a key typed or composed is no shortcut, and a held key acts again only if it's an arrow),
  // spelled out under the core-graph note at the top of this file.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Cmd/Ctrl+S and Cmd/Ctrl+F never reach the browser (Save Page, and the app's search), whether or
      // not the view takes them, as in handleNavKey.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!isTypingKey(event)) saveFavorite();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        return;
      }
      if (isTypingKey(event)) return;
      if (event.repeat && !event.key.startsWith('Arrow')) return;
      if ((event.metaKey || event.ctrlKey) && /^[1-4]$/.test(event.key)) {
        event.preventDefault();
        speakExampleAt(Number(event.key) - 1);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      switch (event.key) {
        case 'ArrowRight':
          event.preventDefault();
          if (word) speakWord(word.word);
          break;
        case 'ArrowLeft':
          event.preventDefault();
          if (page === 'back') setPage('front');
          break;
        case 'ArrowUp':
          event.preventDefault();
          goTo(clampedIndex - 1);
          break;
        case 'ArrowDown':
          event.preventDefault();
          goTo(clampedIndex + 1);
          break;
        case 'p': case 'P':
          event.preventDefault();
          if (word) speakWord(word.word);
          break;
        case 'e': case 'E':
          event.preventDefault();
          readExamples();
          break;
        case 'r': case 'R':
          if (!event.shiftKey) { event.preventDefault(); remember(); }
          break;
        case 's': case 'S':
          event.preventDefault();
          saveFavorite();
          break;
        case ' ': {
          event.preventDefault();
          const state = getPlaybackState();
          if (state.status === 'playing') pauseCurrent();
          else if (state.status === 'paused') resumeCurrent();
          break;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [word, page, clampedIndex, goTo, remember, readExamples, speakExampleAt, saveFavorite]);

  // Trackpad wheel: sideways scroll is the meaning swipe, as on the word card (useWheelNavigation's rule —
  // one move per swipe, momentum ignored until it pauses or is spent, threshold 80) — right says the word,
  // left has no meaning to go back to. Spelled out under the core-graph note at the top of this file.
  useEffect(() => {
    const element = rootRef.current;
    if (!element || !word) return;
    let accumulatedDelta = 0;
    let navigated = false;
    let lastEventAt = -Infinity;
    const handleWheel = (e: WheelEvent) => {
      const delta = Math.abs(e.deltaX);
      if (delta <= Math.abs(e.deltaY)) return;
      if (e.timeStamp - lastEventAt > 200 || (navigated && delta < 4)) {
        accumulatedDelta = 0;
        navigated = false;
      }
      lastEventAt = e.timeStamp;
      if (delta <= 5) return;
      e.preventDefault();
      if (navigated) return;
      accumulatedDelta += e.deltaX;
      if (Math.abs(accumulatedDelta) > 80) {
        navigated = true;
        if (accumulatedDelta > 0) speakWord(word.word);
      }
    };
    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, [word]);

  const handleFrontDoubleClick = (event: React.MouseEvent) => {
    // A double click on a control is two clicks on it, never Got it: the speaker, Close, the favorite, Prev
    // and Next and Word analysis keep their own meaning.
    if ((event.target as HTMLElement | null)?.closest(FRONT_CONTROL_SELECTOR)) return;
    // Avoid triggering when selecting text.
    if (window.getSelection()?.toString().trim()) return;
    remember();
  };

  // The front's touches (vocabWordTouchAction): the native word card's, measured against the screen, the
  // front never scrolling. A still tap in a read band reads its example; a following tap first undoes what
  // it did to playback — the second of a double tap then remembers, so playback ends as the double tap
  // found it, and one landing in the undo's wider window after the gate has closed only undoes.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number } | null>(null);
  // The last read-band tap that changed playback, while it may still be the first tap of a double tap: when
  // and where it landed and what it did, so the second tap can undo it (vocabZoneDoubleTapUndo).
  const firstZoneTapRef = useRef<{ at: number; x: number; y: number; before: VocabZoneTapEffect } | null>(null);
  const onTouchStart = (event: React.TouchEvent) => {
    const touch = event.touches.length === 1 ? event.touches[0] : undefined;
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const onTouchEnd = (event: React.TouchEvent) => {
    const from = touchStart.current;
    touchStart.current = null;
    if (!from || event.changedTouches.length !== 1 || !word) return;
    // A touch that finishes a text selection is the selection's, not a gesture.
    if (window.getSelection()?.toString().trim()) {
      lastTapRef.current = null;
      firstZoneTapRef.current = null;
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    // Controls keep their own taps, so a tap on one is neither a gesture nor half of a double tap.
    const onControl = !!(event.target as HTMLElement | null)?.closest(FRONT_CONTROL_SELECTOR);
    const stillTap = Math.abs(dx) <= 10 && Math.abs(dy) <= 10;
    const action = vocabWordTouchAction(dx, dy, false, stillTap && !onControl
      ? { y: touch.clientY, viewportHeight: window.innerHeight }
      : undefined);

    if (stillTap && !onControl) {
      // The native card's order (vocabStillTapOutcome): the undo is consulted first, for every still
      // tap — its 450 ms window is wider than the 320 ms double-tap gate, so a tap landing between
      // the two undoes the first tap's playback effect and reads nothing — then the gate.
      const outcome = vocabStillTapOutcome(
        firstZoneTapRef.current, lastTapRef.current, event.timeStamp, touch.clientX, touch.clientY,
        typeof action === 'object' && action !== null ? action.zone : null,
      );
      firstZoneTapRef.current = null;
      if (outcome.undo === 'stop') stopCurrent();
      else if (outcome.undo === 'resume') resumeCurrent();
      else if (outcome.undo === 'pause') pauseCurrent();
      if (outcome.remember) {
        lastTapRef.current = null;
        remember();
        return;
      }
      if (outcome.undo) {
        // Spent undoing: it reads nothing and starts no new pairing.
        lastTapRef.current = null;
        return;
      }
      if (outcome.zone !== null) {
        const text = vocabZoneText(word, outcome.zone);
        if (text !== null) {
          const before = getPlaybackState();
          toggleSpeak(text);
          const effect = vocabZoneTapEffect(before, getPlaybackState());
          if (effect) firstZoneTapRef.current = { at: event.timeStamp, x: touch.clientX, y: touch.clientY, before: effect };
        }
      }
      lastTapRef.current = { at: event.timeStamp, x: touch.clientX, y: touch.clientY };
      return;
    }

    lastTapRef.current = null;
    firstZoneTapRef.current = null;
    if (onControl) return;
    switch (action) {
      case 'close': onClose(); break;
      case 'pronounce': speakWord(word.word); break;
      case 'next': goTo(clampedIndex + 1); break;
      case 'previous': goTo(clampedIndex - 1); break;
      // 'reveal-header' is the native card's short pull down; this card's header is always up, so it passes.
      default: break;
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
        ref={rootRef}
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
            <button
              type="button"
              onClick={() => speakWord(word.word)}
              className="rounded-full p-2 text-indigo-600 transition-colors hover:bg-indigo-50"
              title="Pronounce the word"
              aria-label={`Pronounce ${word.word}`}
            >
              <Volume2 size={20} />
            </button>
          </div>
          <p className="mt-3 break-words text-center font-mono text-base text-indigo-700 sm:text-lg">{word.ipa}</p>
          <p lang="zh-CN" className="mt-2 text-center text-lg text-slate-700">{word.chinese}</p>
          <span className={`mt-3 rounded-full px-2.5 py-1 text-xs font-bold ${REGISTER_PRESENTATION[word.analysis.register.level]}`} lang="zh-CN">
            {word.analysis.register.level}
          </span>
          <div className="mt-8 flex items-center gap-2">
            <button
              type="button"
              onClick={remember}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white transition-colors hover:bg-emerald-700"
              title="Got it (R, or double-tap the card)"
            >
              <CheckCircle2 size={15} /> Got it
            </button>
            <button
              type="button"
              onClick={() => setPage('back')}
              className="flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition-colors hover:bg-slate-700"
            >
              Word analysis <ArrowRight size={15} />
            </button>
          </div>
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
            <span className="flex flex-col items-center gap-1 text-center text-[11px] leading-snug text-slate-400">
              <span>Double-tap: Got it · swipe ↑ ↓: next word<span className="hidden sm:inline"> · ←: hear it · →: close · tap the top half for the examples</span></span>
              {onDelete && (
                <button
                  type="button"
                  onClick={deleteShown}
                  className="flex min-h-8 items-center gap-1 rounded-lg px-2 font-semibold text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                  title="Delete this word — Undo brings it back"
                >
                  <Trash2 size={13} /> Delete word
                </button>
              )}
            </span>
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
        onRate={rateFromAnalysis}
        exampleFavorite={exampleFavoriteIds.has(word.id)}
        onToggleExampleFavorite={() => onToggleExampleFavorite(word)}
        onTouchStart={onBackTouchStart}
        onTouchEnd={onBackTouchEnd}
      />

      {rated && (() => {
        const ratedRecord = progressIndex.get(rated.wordId);
        const landed = ratedRecord?.srs && (ratedRecord.srs.lastReviewDate ?? 0) >= rated.at - 1000;
        return (
          <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center" role="status" aria-live="polite">
            <div className="fade-in flex flex-col items-center gap-1 rounded-2xl bg-white px-6 py-4 shadow-2xl">
              <div className="flex items-center gap-3">
                <Sparkles className="h-6 w-6 animate-pulse text-amber-500" />
                <span className="text-lg font-bold text-slate-800">{RATED_LABEL[rated.rating]}</span>
              </div>
              {landed && (
                <span className="text-sm text-slate-500">Next review {nextReviewLabel(ratedRecord.srs.nextReview, rated.at)}</span>
              )}
            </div>
          </div>
        );
      })()}
    </>
  );
}

/**
 * Whether a key is being typed or composed rather than pressed as a shortcut: it goes into a text field,
 * select or editable region, or the input method is composing with it (components/keyboardTarget's
 * isTypingTarget and isImeKey, spelled out under the core-graph note at the top of this file).
 */
function isTypingKey(event: KeyboardEvent): boolean {
  if (event.isComposing || event.keyCode === 229) return true;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
