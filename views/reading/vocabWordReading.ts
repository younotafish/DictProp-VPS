import { isDoubleTap } from '../../components/swipeDirection';
import type { PlaybackState } from '../../services/audio/player';
import { stripSentenceMarkers } from '../../services/sentenceMarkers';
import type { VocabWord } from '../../services/vocabCatalog';

/**
 * What a themed-vocabulary word card reads aloud, and when — the native word card's reading rules
 * (views/detail/cardReading and services/reviewGestures), stated for a catalog word, apart from React so
 * node tests pin them. The gesture rules themselves live with the other touch rules in
 * components/swipeDirection (vocabWordTouchAction); these are the speech rules that ride on them. The two
 * playback rules at the bottom are reviewGestures' zoneTapEffect and zoneDoubleTapUndo, spelled out here
 * rather than imported, for the core-graph reason components/swipeDirection gives: reviewGestures rides in
 * the detail chunk, and importing it from the reading views would factor it into a chunk of its own. The
 * double-tap gate is swipeDirection's own isDoubleTap, imported: that module already rides with these views.
 */

/**
 * A word's readable examples: the first two, markers stripped, trimmed, blanks dropped — the native card's
 * readableExamples rule for a word, from the analysis the catalog carries.
 */
export const vocabWordExamples = (word: VocabWord): string[] =>
  (word.analysis.examples || []).slice(0, 2).map(s => stripSentenceMarkers(s || '').trim()).filter(Boolean);

/**
 * What a tap in eyes-free band `zone` reads: the first example, then the second, where a single one answers
 * both bands (the native card's zoneText rule). Null when the word has none.
 */
export const vocabZoneText = (word: VocabWord, zone: 0 | 1): string | null => {
  const texts = vocabWordExamples(word);
  return texts.length > 0 ? texts[Math.min(zone, texts.length - 1)] : null;
};

/** How many of the two eyes-free bands read something, so the guides draw only those (wordZoneBands' rule). */
export const vocabZoneBands = (word: VocabWord): number => Math.min(2, vocabWordExamples(word).length);

/**
 * Whether showing `wordId` says its word: a card says its word once as it shows, and not again for the same
 * card (pronounceOnCardChange's rule, minus example auto-play, which this card doesn't have).
 */
export const vocabPronounceOnChange = (wordId: string, lastWordId: string | null): 'say' | 'skip' =>
  wordId === lastWordId ? 'skip' : 'say';

/** What a read-band tap did to playback: started its sentence, or paused or resumed the one already playing. */
export type VocabZoneTapEffect = 'started' | 'paused' | 'resumed';

/**
 * What a read-band tap did to playback, read from the engine's state just before and just after it
 * (reviewGestures' zoneTapEffect): a sentence loading that wasn't was started (or restarted near its end),
 * the same sentence going from playing to paused was paused and from paused to playing resumed. Null when
 * the tap changed nothing, as on a sentence still loading.
 */
export function vocabZoneTapEffect(before: PlaybackState, after: PlaybackState): VocabZoneTapEffect | null {
  if (after.status === 'loading') return before.status === 'loading' && before.text === after.text ? null : 'started';
  if (before.text !== after.text) return null;
  if (before.status === 'playing' && after.status === 'paused') return 'paused';
  if (before.status === 'paused' && after.status === 'playing') return 'resumed';
  return null;
}

/** Two taps this close in time and space are a double tap. */
const DOUBLE_TAP_MS = 450;
const DOUBLE_TAP_PX = 40;

/**
 * Whether a still tap at (x, y), `now`, is the second of a double tap whose first was the read-band tap
 * `first`, and if so how to undo what that one did (`before`): stop what it started, resume what it paused,
 * pause what it resumed (reviewGestures' zoneDoubleTapUndo). A double tap is Got it, so it leaves playback
 * as it found it. Null when there was no such first tap or this one came more than 450 ms later or more
 * than 40 px away.
 */
export function vocabZoneDoubleTapUndo(
  first: { at: number; x: number; y: number; before: VocabZoneTapEffect } | null,
  now: number,
  x: number,
  y: number,
): 'stop' | 'resume' | 'pause' | null {
  if (!first || now - first.at > DOUBLE_TAP_MS || Math.abs(x - first.x) > DOUBLE_TAP_PX || Math.abs(y - first.y) > DOUBLE_TAP_PX) {
    return null;
  }
  switch (first.before) {
    case 'started': return 'stop';
    case 'paused': return 'resume';
    case 'resumed': return 'pause';
  }
}

/** What one still tap on the front comes to, in the native card's order (useWordGestures). */
export interface VocabStillTapOutcome {
  /** Undo the previous band tap's playback effect, when this tap lands in that tap's window. */
  undo: 'stop' | 'resume' | 'pause' | null;
  /** This tap is the second of a double tap: Got it. */
  remember: boolean;
  /** The band this tap reads when it neither undoes nor remembers; null when it reads nothing. */
  zone: 0 | 1 | null;
}

/**
 * A still tap's outcome, decided in the native card's order: the undo is consulted FIRST, for every still
 * tap, and only then the double-tap gate. The undo's window (450 ms, vocabZoneDoubleTapUndo) is wider than
 * the gate's (320 ms, isDoubleTap), so a tap landing between the two undoes what the first tap did to
 * playback and reads nothing — it is not a fresh tap that toggles playback again, and it is not Got it
 * either. A tap inside both windows undoes and remembers: playback ends as the double tap found it. `band`
 * is the read band the tap lands in, or null for the inert lower half.
 */
export function vocabStillTapOutcome(
  firstZoneTap: { at: number; x: number; y: number; before: VocabZoneTapEffect } | null,
  lastTap: { at: number; x: number; y: number } | null,
  now: number,
  x: number,
  y: number,
  band: 0 | 1 | null,
): VocabStillTapOutcome {
  const undo = vocabZoneDoubleTapUndo(firstZoneTap, now, x, y);
  const remember = isDoubleTap(lastTap, now, x, y);
  if (undo) return { undo, remember, zone: null };
  if (remember) return { undo: null, remember: true, zone: null };
  return { undo: null, remember: false, zone: band };
}
