/**
 * The direction of a touch that moved `dx`, `dy` pixels, if it was a sideways swipe: more than `minPx` sideways and
 * more than half again as far sideways as up or down. Null for anything else, a scroll or a tap. The touch handlers
 * that page sideways share this rule, each with its own distance: the Notebook's rows and carousel and the search
 * sheet's meanings 50 px, the review popup and the card view 60 px.
 */
export const swipeDirection = (dx: number, dy: number, minPx = 50): 'left' | 'right' | null => {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (!(absX > absY * 1.5 && absX > minPx)) return null;
  return dx < 0 ? 'left' : 'right';
};

/** Two still taps this close in time and space are a double tap: sentence review's window (useSentenceGestures). */
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 40;

/** Whether a tap at `at`, (x, y) is the second of a double tap whose first tap was `first`. */
export function isDoubleTap(first: { at: number; x: number; y: number } | null, at: number, x: number, y: number): boolean {
  return !!first && at - first.at < DOUBLE_TAP_MS && Math.abs(x - first.x) < DOUBLE_TAP_PX && Math.abs(y - first.y) < DOUBLE_TAP_PX;
}

/** A finger that moved no more than this either way is a tap, not a swipe or a scroll (the card view's rule). */
const TAP_MOVE_MAX = 10;
/** A vertical swipe travels further than this (the card view's thresholds, views/detail/touchGestures). */
const SWIPE_MIN = 50;
/** Vertical swipes shorter than this are short... */
const SHORT_SWIPE_MAX = 120;
/** ...and from this length on they're long, and change the word. */
const LONG_SWIPE_MIN = 120;
/** Horizontal swipes are more sensitive: anything past this changes the meaning or says the word. */
const HORIZONTAL_SWIPE_MIN = 60;

export type VocabWordTouchAction =
  | 'close'
  | 'pronounce'
  | 'show-front'
  | 'next'
  | 'previous'
  | 'reveal-header'
  | 'tap'
  | { kind: 'read-zone'; zone: 0 | 1 }
  | null;

/**
 * The eyes-free band a tap at `y` in a box of `viewportHeight` lands in: the top quarter is band 0, the
 * second quarter band 1, the bottom half inert (-1) — components/eyesFreeBands' eyesFreeZoneAt, spelled out
 * here for the core-graph reason given below (that module rides inside the chunks that use it, and importing
 * it from this shared module would factor it into a chunk of its own).
 */
const bandAt = (y: number, viewportHeight: number): 0 | 1 | -1 =>
  y < viewportHeight / 4 ? 0 : y < viewportHeight / 2 ? 1 : -1;

/**
 * A themed-vocabulary word card, on either of its pages — the native word card's gestures (views/detail's
 * wordTouchAction), at a catalog word's scale. The card has a single meaning, so the meaning swipes land where
 * they land there on a lone meaning: a swipe left says the word (the system voice), and a swipe right, with no
 * meaning before this one, leaves the run. A still tap off the controls reads by the eyes-free bands, the top
 * quarter the first example and the second quarter the second (`tap` says where it landed, against the screen;
 * a tap in the inert bottom half only pairs into a double tap). The front never scrolls, so it stands at both
 * edges at once: a short pull down is the native card's reveal-the-header (this card's header is always up, so
 * the view lets it pass), and a long vertical swipe either way moves through the run, up for the next word,
 * down for the previous. The back scrolls, so only a sideways swipe acts there — either way back to the front,
 * as on a sentence's analysis page — and a vertical drag is the page's own scroll. The rule lives here, with
 * the sideways rule it is built on, rather than in the detail views' gesture module: that module belongs to
 * the detail chunk, and importing it from the vocab card would factor it (and the modules under it) into
 * chunks of their own, over the service worker's core-graph budget.
 */
export function vocabWordTouchAction(
  dx: number,
  dy: number,
  onAnalysisPage: boolean,
  tap?: { y: number; viewportHeight: number },
): VocabWordTouchAction {
  if (onAnalysisPage) return swipeDirection(dx, dy, HORIZONTAL_SWIPE_MIN) !== null ? 'show-front' : null;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX <= TAP_MOVE_MAX && absY <= TAP_MOVE_MAX) {
    const zone = tap ? bandAt(tap.y, tap.viewportHeight) : -1;
    return zone === -1 ? 'tap' : { kind: 'read-zone', zone };
  }
  const sideways = swipeDirection(dx, dy, HORIZONTAL_SWIPE_MIN);
  if (sideways === 'left') return 'pronounce';
  if (sideways === 'right') return 'close';
  if (absY > absX * 1.5 && absY > SWIPE_MIN) {
    if (dy > 0 && absY < SHORT_SWIPE_MAX) return 'reveal-header';
    if (absY >= LONG_SWIPE_MIN) return dy < 0 ? 'next' : 'previous';
  }
  return null;
}
