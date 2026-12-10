import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlaybackState } from '../../services/audio/player.ts';
import type { VocabWord } from '../../services/vocabCatalog.ts';
import {
  vocabPronounceOnChange, vocabStillTapOutcome, vocabWordExamples, vocabZoneBands, vocabZoneDoubleTapUndo,
  vocabZoneTapEffect, vocabZoneText, type VocabZoneTapEffect,
} from '../../views/reading/vocabWordReading.ts';

const wordWith = (examples: string[]): VocabWord => ({ analysis: { examples } }) as unknown as VocabWord;

test('a vocab word\'s readable examples are its first two, markers stripped and trimmed, blanks dropped', () => {
  assert.deepEqual(
    vocabWordExamples(wordWith(['  The penne [[holds]] the sauce. ', 'A second one.', 'A third never reads.'])),
    ['The penne holds the sauce.', 'A second one.'],
  );
  // The first two are taken before blanks drop, as on the native card: a blank among them leaves one.
  assert.deepEqual(vocabWordExamples(wordWith(['One.', '  ', 'Three.'])), ['One.']);
  assert.deepEqual(vocabWordExamples(wordWith([])), []);
});

test('a band tap reads the first example, then the second, and a single example answers both bands', () => {
  const two = wordWith(['One.', 'Two.']);
  assert.equal(vocabZoneText(two, 0), 'One.');
  assert.equal(vocabZoneText(two, 1), 'Two.');
  assert.equal(vocabZoneBands(two), 2);
  const one = wordWith(['Only.']);
  assert.equal(vocabZoneText(one, 0), 'Only.');
  assert.equal(vocabZoneText(one, 1), 'Only.', 'the single example answers the second band too');
  assert.equal(vocabZoneBands(one), 1);
  const none = wordWith([]);
  assert.equal(vocabZoneText(none, 0), null);
  assert.equal(vocabZoneBands(none), 0);
});

test('a card says its word as it shows, and not again for the same card', () => {
  assert.equal(vocabPronounceOnChange('pasta-shapes:03', null), 'say');
  assert.equal(vocabPronounceOnChange('pasta-shapes:03', 'pasta-shapes:02'), 'say');
  assert.equal(vocabPronounceOnChange('pasta-shapes:03', 'pasta-shapes:03'), 'skip');
});

const state = (text: string | null, status: PlaybackState['status']): PlaybackState => ({ text, status });

test('a band tap\'s effect reads from the playback state before and after it', () => {
  assert.equal(vocabZoneTapEffect(state(null, 'idle'), state('One.', 'loading')), 'started');
  assert.equal(vocabZoneTapEffect(state('One.', 'playing'), state('One.', 'paused')), 'paused');
  assert.equal(vocabZoneTapEffect(state('One.', 'paused'), state('One.', 'playing')), 'resumed');
  assert.equal(vocabZoneTapEffect(state('One.', 'loading'), state('One.', 'loading')), null, 'still loading changed nothing');
  assert.equal(vocabZoneTapEffect(state('One.', 'playing'), state('Two.', 'loading')), 'started', 'a tap that starts another sentence started it');
});

test('a double tap undoes what its first band tap did to playback, within 450 ms and 40 px', () => {
  const first = { at: 1_000, x: 200, y: 100, before: 'started' as const };
  assert.equal(vocabZoneDoubleTapUndo(first, 1_200, 210, 110), 'stop', 'what it started stops');
  assert.equal(vocabZoneDoubleTapUndo({ ...first, before: 'paused' as const }, 1_200, 200, 100), 'resume');
  assert.equal(vocabZoneDoubleTapUndo({ ...first, before: 'resumed' as const }, 1_200, 200, 100), 'pause');
  assert.equal(vocabZoneDoubleTapUndo(first, 1_451, 200, 100), null, 'the window has closed');
  assert.equal(vocabZoneDoubleTapUndo(first, 1_200, 241, 100), null, 'too far sideways');
  assert.equal(vocabZoneDoubleTapUndo(first, 1_200, 200, 141), null, 'too far up or down');
  assert.equal(vocabZoneDoubleTapUndo(null, 1_200, 200, 100), null, 'no first tap');
});

interface StillTap { at: number; band: 0 | 1 | null; effect?: VocabZoneTapEffect }

/**
 * The view's still-tap bookkeeping, driven tap by tap at one spot in band country: a band tap whose read
 * changed playback records the effect a later tap can undo, and each tap's outcome is applied in the
 * view's order — undo, then remember, then read. `effect` is what the tap's read did to playback, as
 * vocabZoneTapEffect would read it; a tap without one changed nothing.
 */
const runStillTaps = (taps: StillTap[]) => {
  let firstZoneTap: { at: number; x: number; y: number; before: VocabZoneTapEffect } | null = null;
  let lastTap: { at: number; x: number; y: number } | null = null;
  const log = { undos: [] as string[], remembers: 0, reads: [] as (0 | 1)[] };
  for (const tap of taps) {
    const outcome = vocabStillTapOutcome(firstZoneTap, lastTap, tap.at, 200, 100, tap.band);
    firstZoneTap = null;
    if (outcome.undo) log.undos.push(outcome.undo);
    if (outcome.remember) { lastTap = null; log.remembers += 1; continue; }
    if (outcome.undo) { lastTap = null; continue; }
    if (outcome.zone !== null) {
      log.reads.push(outcome.zone);
      if (tap.effect) firstZoneTap = { at: tap.at, x: 200, y: 100, before: tap.effect };
    }
    lastTap = { at: tap.at, x: 200, y: 100 };
  }
  return log;
};

test('a still tap between the double-tap gate (320 ms) and the undo window (450 ms) undoes the first tap and reads nothing', () => {
  // The native card's order: the undo is consulted on every still tap, so this tap is spent undoing —
  // no fresh toggle of playback, and no Got it either. Pinned at both ends of the in-between stretch.
  for (const secondAt of [1_330, 1_400, 1_450]) {
    const log = runStillTaps([
      { at: 1_000, band: 0, effect: 'started' },
      { at: secondAt, band: 0 },
    ]);
    assert.deepEqual(log.undos, ['stop'], `the tap at ${secondAt} stops what the first started`);
    assert.equal(log.remembers, 0, 'past the gate it is no double tap');
    assert.deepEqual(log.reads, [0], 'it does not read the band again');
  }
  // The same stretch undoes a pause by resuming, and a resume by pausing.
  assert.deepEqual(runStillTaps([{ at: 1_000, band: 0, effect: 'paused' }, { at: 1_400, band: 0 }]).undos, ['resume']);
  assert.deepEqual(runStillTaps([{ at: 1_000, band: 0, effect: 'resumed' }, { at: 1_400, band: 0 }]).undos, ['pause']);
});

test('a second tap inside the gate is still a double tap: it undoes the first tap, then remembers', () => {
  const log = runStillTaps([
    { at: 1_000, band: 0, effect: 'started' },
    { at: 1_200, band: 0 },
  ]);
  assert.deepEqual(log.undos, ['stop'], 'playback ends as the double tap found it');
  assert.equal(log.remembers, 1, 'Got it');
  assert.deepEqual(log.reads, [0], 'the second tap reads nothing itself');
});

test('a tap after the undo window has closed reads its band afresh, and one after an inert tap has nothing to undo', () => {
  const late = runStillTaps([
    { at: 1_000, band: 0, effect: 'started' },
    { at: 1_451, band: 0 },
  ]);
  assert.deepEqual(late.undos, []);
  assert.equal(late.remembers, 0);
  assert.deepEqual(late.reads, [0, 0], 'past 450 ms the tap toggles the band again');
  const inertFirst = runStillTaps([
    { at: 1_000, band: null },
    { at: 1_400, band: 1 },
  ]);
  assert.deepEqual(inertFirst.undos, [], 'the first tap changed no playback');
  assert.equal(inertFirst.remembers, 0);
  assert.deepEqual(inertFirst.reads, [1], 'the in-between stretch only spends a tap on an undo there is');
});
