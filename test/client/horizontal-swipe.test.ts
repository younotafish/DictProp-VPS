import assert from 'node:assert/strict';
import test from 'node:test';
import { isDoubleTap, swipeDirection } from '../../components/swipeDirection.ts';
import { touchFacts } from '../../views/detail/touchGestures.ts';

test('a swipe is more than 50 px sideways and half again as far sideways as up or down', () => {
  assert.equal(swipeDirection(-60, 0), 'left');
  assert.equal(swipeDirection(60, 10), 'right');
  assert.equal(swipeDirection(-90, 59), 'left');
  // Too short, or too steep: a tap or a scroll.
  assert.equal(swipeDirection(50, 0), null);
  assert.equal(swipeDirection(-49, 0), null);
  assert.equal(swipeDirection(90, 60), null);
  assert.equal(swipeDirection(0, 200), null);
  assert.equal(swipeDirection(0, 0), null);
});

test('two taps within 320 ms and 40 px pair into a double tap; later or farther ones do not', () => {
  const first = { at: 1_000, x: 200, y: 400 };
  assert.equal(isDoubleTap(first, 1_319, 210, 390), true);
  assert.equal(isDoubleTap(first, 1_320, 200, 400), false, 'the window has closed');
  assert.equal(isDoubleTap(first, 1_100, 241, 400), false, 'too far sideways');
  assert.equal(isDoubleTap(first, 1_100, 200, 359), false, 'too far up or down');
  assert.equal(isDoubleTap(null, 1_100, 200, 400), false, 'no first tap');
});

test('the review popup and the card view ask for 60 px, with the same slope', () => {
  assert.equal(swipeDirection(55, 0, 60), null);
  assert.equal(swipeDirection(-60, 0, 60), null);
  assert.equal(swipeDirection(61, 0, 60), 'right');
  assert.equal(swipeDirection(-61, 40, 60), 'left');
  assert.equal(swipeDirection(-90, 60, 60), null);
  // The card view's touches classify by the same rule.
  for (const [dx, dy] of [[55, 0], [61, 0], [-61, 40], [-90, 60], [-200, 133], [-200, 134]]) {
    assert.equal(touchFacts(dx, dy, null).isHorizontalSwipe, swipeDirection(dx, dy, 60) !== null, `${dx}, ${dy}`);
  }
});
