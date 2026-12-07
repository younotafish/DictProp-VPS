import assert from 'node:assert/strict';
import test from 'node:test';
import { EDGE_SWIPE_MIN_PX, isEdgeSwipeBack } from '../../views/reading/useEdgeSwipeBack.ts';

test('a rightward swipe counts as back wherever it starts, once it travels far enough, mostly sideways', () => {
  // The rule takes only the travel, never a start position: the same drag counts from the left edge, from
  // the middle of the screen over a sentence row, or from the filter chips row alike — there is no edge
  // band and no exempt surface left to start outside of.
  assert.ok(isEdgeSwipeBack(120, 10));
  assert.ok(isEdgeSwipeBack(EDGE_SWIPE_MIN_PX + 1, 0));
  assert.ok(isEdgeSwipeBack(300, 40));
});

test('a touch that falls short, goes left, or mostly scrolls is not a swipe back', () => {
  // Short of the travel distance.
  assert.ok(!isEdgeSwipeBack(EDGE_SWIPE_MIN_PX - 10, 0));
  // Exactly the distance is not past it (the shared sideways rule asks for more).
  assert.ok(!isEdgeSwipeBack(EDGE_SWIPE_MIN_PX, 0));
  // Leftward is the other way — the chips row's own scroll keeps those.
  assert.ok(!isEdgeSwipeBack(-120, 10));
  assert.ok(!isEdgeSwipeBack(-300, 0));
  // A vertical scroll that drifts right on the way.
  assert.ok(!isEdgeSwipeBack(80, 100));
  assert.ok(!isEdgeSwipeBack(80, -100));
  // A diagonal drag more up or down than the sideways rule allows (half again as far sideways).
  assert.ok(!isEdgeSwipeBack(90, 70));
  assert.ok(isEdgeSwipeBack(110, 70));
});
