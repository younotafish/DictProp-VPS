import assert from 'node:assert/strict';
import test from 'node:test';
import { EDGE_SWIPE_EDGE_PX, EDGE_SWIPE_MIN_PX, isEdgeSwipeBack } from '../../views/reading/useEdgeSwipeBack.ts';

test('an edge swipe back starts in the left edge band and travels right, mostly sideways', () => {
  // From the band's outer edge, well past the distance, nearly level.
  assert.ok(isEdgeSwipeBack(EDGE_SWIPE_EDGE_PX, 120, 10));
  assert.ok(isEdgeSwipeBack(0, EDGE_SWIPE_MIN_PX + 1, 0));
  // A hair further right than the band is an ordinary surface swipe, not an edge swipe.
  assert.ok(!isEdgeSwipeBack(EDGE_SWIPE_EDGE_PX + 1, 120, 10));
});

test('a touch that falls short, goes left, or mostly scrolls is not an edge swipe back', () => {
  // Short of the travel distance.
  assert.ok(!isEdgeSwipeBack(10, EDGE_SWIPE_MIN_PX - 10, 0));
  // Exactly the distance is not past it (the shared sideways rule asks for more).
  assert.ok(!isEdgeSwipeBack(10, EDGE_SWIPE_MIN_PX, 0));
  // Leftward is the other way.
  assert.ok(!isEdgeSwipeBack(10, -120, 10));
  // A vertical scroll that happens to start at the edge and drift right.
  assert.ok(!isEdgeSwipeBack(10, 80, 100));
  assert.ok(!isEdgeSwipeBack(10, 80, -100));
  // A diagonal drag more up or down than the sideways rule allows (half again as far sideways).
  assert.ok(!isEdgeSwipeBack(10, 90, 70));
  assert.ok(isEdgeSwipeBack(10, 110, 70));
});
