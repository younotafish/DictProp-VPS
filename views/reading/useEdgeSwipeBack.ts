import { useCallback, useEffect, useRef, type RefCallback } from 'react';
import { swipeDirection } from '../../components/swipeDirection';

/**
 * Swipe-right-to-go-back for the reading screens (a catalog collection, an essay), WeChat-style: a touch
 * that starts anywhere on the screen and travels right, mostly sideways, goes back, as the screen's back
 * arrow and Esc do. There is no edge band and no exempt surface — a rightward drag that starts on a sentence
 * row, on the header, or on the filter chips' row counts alike; the chips row keeps only its leftward
 * drags, which scroll it as before.
 *
 * The screens pair this with `touch-action: pan-y pinch-zoom` on the screen root and on its scroller, so
 * the browser pans vertically only and a rightward drag never moves the content under the finger (with the
 * default `touch-action: auto` the browser claims the drag as a native sideways pan and the list visibly
 * slides). The one surface that CSS cannot exempt — the chips row, whose own sideways scrolling must stay
 * `auto` — is covered here instead: the touchmove listener is native and non-passive, and once a drag reads
 * as sideways it preventDefaults, so nothing is dragged along for the rest of the gesture either. Back
 * itself runs on touchend, when the whole travel is known. Sentence review needs no share of this: its own
 * touch rules already send a rightward swipe back (touchGestures.ts sentenceTouchAction).
 */

/** How far right the touch must travel before it counts as back: past the shared sideways-swipe distance. */
export const EDGE_SWIPE_MIN_PX = 64;
/**
 * How far a drag must travel, still mostly sideways by the shared rule, before this hook claims it and
 * starts preventDefaulting its moves: early enough that nothing on screen has visibly moved yet.
 */
const SWIPE_CLAIM_PX = 10;

/**
 * Whether a finished touch was a swipe back: it moved right by the shared sideways rule (swipeDirection:
 * more than EDGE_SWIPE_MIN_PX, and more than half again as far sideways as up or down), wherever on the
 * screen it started, so a vertical scroll, however long and however far it drifts right, never counts.
 */
export function isEdgeSwipeBack(dx: number, dy: number): boolean {
  return swipeDirection(dx, dy, EDGE_SWIPE_MIN_PX) === 'right';
}

/** The root props a reading screen spreads on its outermost element for swipe back: just the ref. */
export interface EdgeSwipeBackRootProps {
  ref: RefCallback<HTMLDivElement>;
}

/**
 * Swipe back on a reading screen: `onBack` runs when a lone touch ends far enough right (isEdgeSwipeBack).
 * The listeners are native, attached through the returned ref, because claiming a drag mid-flight takes a
 * non-passive touchmove, which React's delegated handlers cannot give. A second finger landing makes the
 * touch something else (a chord, a pinch) and drops it, as does the touch being cancelled — which is also
 * how a vertical scroll ends here, the browser taking it over under `touch-action: pan-y`.
 */
export function useEdgeSwipeBack(onBack: () => void): EdgeSwipeBackRootProps {
  const backRef = useRef(onBack);
  useEffect(() => { backRef.current = onBack; });
  const detachRef = useRef<(() => void) | null>(null);

  const ref = useCallback<RefCallback<HTMLDivElement>>(element => {
    detachRef.current?.();
    detachRef.current = null;
    if (!element) return;
    let start: { x: number; y: number; claimed: boolean } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches.length === 1 ? event.touches[0] : undefined;
      start = touch ? { x: touch.clientX, y: touch.clientY, claimed: false } : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!start || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!start.claimed
        && swipeDirection(touch.clientX - start.x, touch.clientY - start.y, SWIPE_CLAIM_PX) === 'right') {
        start.claimed = true;
      }
      if (start.claimed) event.preventDefault();
    };
    const onTouchEnd = (event: TouchEvent) => {
      const from = start;
      start = null;
      if (!from || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      if (isEdgeSwipeBack(touch.clientX - from.x, touch.clientY - from.y)) backRef.current();
    };
    const onTouchCancel = () => { start = null; };
    element.addEventListener('touchstart', onTouchStart, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd);
    element.addEventListener('touchcancel', onTouchCancel);
    detachRef.current = () => {
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  return { ref };
}
