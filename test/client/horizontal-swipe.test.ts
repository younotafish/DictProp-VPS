import assert from 'node:assert/strict';
import test from 'node:test';
import { isDoubleTap, swipeDirection, vocabWordTouchAction } from '../../components/swipeDirection.ts';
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

test('on a vocab word card\'s front a swipe left says the word and a swipe right leaves, as on a native card with a single meaning', () => {
  assert.equal(vocabWordTouchAction(-80, 0, false), 'pronounce');
  assert.equal(vocabWordTouchAction(80, 0, false), 'close');
  assert.equal(vocabWordTouchAction(55, 0, false), null, 'sideways needs past 60 px');
  assert.equal(vocabWordTouchAction(90, 61, false), null, 'not mostly sideways');
});

test('on a vocab word card\'s front a long vertical swipe moves through the run and a short pull down reveals the header', () => {
  assert.equal(vocabWordTouchAction(0, -130, false), 'next');
  assert.equal(vocabWordTouchAction(0, 130, false), 'previous');
  assert.equal(vocabWordTouchAction(0, 80, false), 'reveal-header', 'a short pull down from the top');
  assert.equal(vocabWordTouchAction(0, -80, false), null, 'a short pull up does nothing');
  assert.equal(vocabWordTouchAction(0, -60, false), null, 'a vertical drag under the long-swipe length does nothing');
  assert.equal(vocabWordTouchAction(40, 60, false), null, 'not mostly vertical, and not past it either');
});

test('on a vocab word card\'s front a finger that barely moved is a tap: in a read band it reads, in the bottom half it only pairs into a double tap', () => {
  const tapAt = (y: number) => ({ y, viewportHeight: 800 });
  assert.deepEqual(vocabWordTouchAction(10, -10, false, tapAt(100)), { kind: 'read-zone', zone: 0 }, 'the top quarter');
  assert.deepEqual(vocabWordTouchAction(-3, 2, false, tapAt(300)), { kind: 'read-zone', zone: 1 }, 'the second quarter');
  assert.equal(vocabWordTouchAction(10, -10, false, tapAt(600)), 'tap', 'the bottom half is inert');
  assert.equal(vocabWordTouchAction(-3, 2, false), 'tap', 'no tap position given is the inert half');
  assert.equal(vocabWordTouchAction(11, 0, false, tapAt(100)), null, 'past the tap rule it is no tap, wherever it lands');
  assert.equal(vocabWordTouchAction(0, 11, false, tapAt(300)), null);
});

test('two taps within 320 ms and 40 px pair into a double tap; later or farther ones do not', () => {
  const first = { at: 1_000, x: 200, y: 400 };
  assert.equal(isDoubleTap(first, 1_319, 210, 390), true);
  assert.equal(isDoubleTap(first, 1_320, 200, 400), false, 'the window has closed');
  assert.equal(isDoubleTap(first, 1_100, 241, 400), false, 'too far sideways');
  assert.equal(isDoubleTap(first, 1_100, 200, 359), false, 'too far up or down');
  assert.equal(isDoubleTap(null, 1_100, 200, 400), false, 'no first tap');
});

test('on a vocab word card\'s back a sideways swipe either way returns to the front, and a vertical drag only scrolls', () => {
  assert.equal(vocabWordTouchAction(80, 0, true), 'show-front');
  assert.equal(vocabWordTouchAction(-80, 0, true), 'show-front');
  assert.equal(vocabWordTouchAction(-61, 40, true), 'show-front');
  assert.equal(vocabWordTouchAction(0, -200, true), null, 'a long vertical drag is the analysis\'s own scroll');
  assert.equal(vocabWordTouchAction(0, 200, true), null);
  assert.equal(vocabWordTouchAction(90, 61, true), null, 'not mostly sideways');
  assert.equal(vocabWordTouchAction(55, 0, true), null, 'sideways needs past 60 px');
  assert.equal(vocabWordTouchAction(3, -2, true), null, 'a tap on the back does nothing');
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
