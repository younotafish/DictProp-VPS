import { useRef, type TouchEvent as ReactTouchEvent } from 'react';
import { swipeDirection } from '../../components/swipeDirection';

/**
 * iOS-style edge-swipe back for the reading screens (a catalog collection, an essay): a touch that starts in
 * the left edge band and travels right, mostly sideways, goes back, as the screen's back arrow and Esc do.
 * Only the edge band starts it, so the lists' own gestures — vertical scrolling, a row's taps and buttons, the
 * filter chips' sideways scroll — keep every touch that starts anywhere else, and a touch that starts on a
 * sideways scroller keeps that scroller (see useEdgeSwipeBack). Sentence review needs no share of this: its
 * own touch rules already send a rightward swipe back (touchGestures.ts sentenceTouchAction).
 */

/** How close to the left edge a touch must start, in pixels: iOS's edge band, give or take. */
export const EDGE_SWIPE_EDGE_PX = 24;
/** How far right the touch must travel before it counts as back: past the shared sideways-swipe distance. */
export const EDGE_SWIPE_MIN_PX = 64;

/**
 * Whether a finished touch was an edge-swipe back: it started in the edge band (`startX`) and moved right by
 * the shared sideways rule (swipeDirection: far enough, and more than half again as far sideways as up or
 * down), so a vertical scroll from the edge, however long, never counts.
 */
export function isEdgeSwipeBack(startX: number, dx: number, dy: number): boolean {
  return startX <= EDGE_SWIPE_EDGE_PX && swipeDirection(dx, dy, EDGE_SWIPE_MIN_PX) === 'right';
}

/**
 * Whether the touch starts on something that scrolls sideways — the filter chips' row is the reading screens'
 * one — walking up from its target to the first ancestor that can. Such a touch belongs to that scroller: a
 * rightward drag there scrolls it back, and must not also leave the screen.
 */
function startsOnSidewaysScroller(target: EventTarget | null): boolean {
  let element = target instanceof Element ? target : null;
  for (let depth = 0; element && depth < 8; depth += 1, element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth + 1) {
      const overflowX = window.getComputedStyle(element).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') return true;
    }
  }
  return false;
}

/** The touch handlers a reading screen spreads on its root for edge-swipe back. */
export interface EdgeSwipeBackHandlers {
  onTouchStart: (event: ReactTouchEvent) => void;
  onTouchEnd: (event: ReactTouchEvent) => void;
  onTouchCancel: () => void;
}

/**
 * Edge-swipe back on a reading screen: `onBack` runs when a lone touch that started in the left edge band —
 * and not on a sideways scroller — ends far enough right. A second finger landing makes the touch something
 * else (a chord, a pinch) and drops it, as does the touch being cancelled.
 */
export function useEdgeSwipeBack(onBack: () => void): EdgeSwipeBackHandlers {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: event => {
      const touch = event.touches.length === 1 ? event.touches[0] : undefined;
      start.current = touch && !startsOnSidewaysScroller(event.target)
        ? { x: touch.clientX, y: touch.clientY }
        : null;
    },
    onTouchEnd: event => {
      const from = start.current;
      start.current = null;
      if (!from || event.changedTouches.length !== 1) return;
      const touch = event.changedTouches[0];
      if (isEdgeSwipeBack(from.x, touch.clientX - from.x, touch.clientY - from.y)) onBack();
    },
    onTouchCancel: () => { start.current = null; },
  };
}
