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
