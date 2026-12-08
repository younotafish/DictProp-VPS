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

export type VocabWordTouchAction =
  | 'close'
  | 'show-analysis'
  | 'show-front'
  | 'next'
  | 'previous'
  | 'tap'
  | null;

/**
 * A themed-vocabulary word card, on either of its pages. The front never scrolls: sideways, a swipe right
 * leaves the run and one left opens the analysis; a mostly vertical drag past 60 px moves through the run; a
 * finger that barely moved is a tap, which the view pairs into a double tap (Got it). The back scrolls, so
 * only a sideways swipe acts there — either way back to the front, as on a sentence's analysis page — and a
 * vertical drag is the page's own scroll. The rule lives here, with the sideways rule it is built on, rather
 * than in the detail views' gesture module: that module belongs to the detail chunk, and importing it from
 * the vocab card would factor it (and the modules under it) into chunks of their own, over the service
 * worker's core-graph budget.
 */
export function vocabWordTouchAction(dx: number, dy: number, onAnalysisPage: boolean): VocabWordTouchAction {
  const sideways = swipeDirection(dx, dy, 60);
  if (onAnalysisPage) return sideways !== null ? 'show-front' : null;
  if (sideways === 'right') return 'close';
  if (sideways === 'left') return 'show-analysis';
  if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) return dy < 0 ? 'next' : 'previous';
  if (Math.abs(dx) <= TAP_MOVE_MAX && Math.abs(dy) <= TAP_MOVE_MAX) return 'tap';
  return null;
}
