import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AutoPlayCountdown } from '../../components/AutoPlayCountdown.tsx';
import { SentencePlaybackControls } from '../../views/detail/SentencePlaybackControls.tsx';
import { WordPlaybackControls } from '../../views/detail/WordPlaybackControls.tsx';
import { useSentencePlayback } from '../../views/detail/useSentencePlayback.ts';
import type { StoredItem } from '../../types.ts';

// The card view's playback controls (views/detail/SentencePlaybackControls.tsx, WordPlaybackControls.tsx) and the
// Duration countdown (components/AutoPlayCountdown.tsx), rendered to markup, and what sentence review's taps and keys do
// to auto-play (views/detail/useSentencePlayback.ts).

const noop = () => {};
const sentenceControls = (props: Partial<ComponentProps<typeof SentencePlaybackControls>> = {}) =>
  renderToStaticMarkup(createElement(SentencePlaybackControls, {
    onSpeechStyleChange: noop, autoPlaying: true, onSettingsButton: noop, showPanel: false, onClosePanel: noop, onStart: noop,
    countdownStartedAt: null, timerMinutes: 20, onCycleTimer: noop, repeats: 3, onCycleRepeats: noop, gap: 2000,
    onCycleGap: noop, onStop: noop, ...props,
  }));
/** The settings button's opening tag and what it draws. */
const settingsButton = (markup: string) => {
  const match = markup.match(/<button[^>]*aria-label="Settings[^"]*"[^>]*>(.*?)<\/button>/);
  assert.ok(match, 'the settings button');
  return { tag: match[0].slice(0, match[0].indexOf('>') + 1), icon: match[1] };
};

test('the one floating button is Settings: green while auto-play runs, with a pause badge while it is paused', () => {
  const stopped = settingsButton(sentenceControls({ autoPlaying: false }));
  assert.match(stopped.tag, /aria-label="Settings"/);
  assert.match(stopped.tag, /bg-white/);
  assert.match(stopped.icon, /lucide-settings-2/);

  const running = settingsButton(sentenceControls());
  assert.match(running.tag, /aria-label="Settings \(auto-play on\)"/);
  assert.match(running.tag, /bg-emerald-500/);

  const paused = settingsButton(sentenceControls({ paused: true }));
  assert.match(paused.tag, /aria-label="Settings \(auto-play paused\)"/);
  assert.match(paused.icon, /lucide-pause/);
  // Same size and place either way (test/client/card-float-geometry.test.ts measures the running one).
  assert.equal(paused.tag.match(/class="([^"]*)"/)?.[1], running.tag.match(/class="([^"]*)"/)?.[1]);
  // Nothing floats beside it: the voice switch lives in the panel.
  assert.doesNotMatch(sentenceControls({ showPanel: false }), /role="group"/);
});

test('auto-play starts from the panel\'s Start, and while it runs the panel offers Stop, and Resume while paused', () => {
  const markup = (props: Partial<ComponentProps<typeof SentencePlaybackControls>>) =>
    ({ html: sentenceControls({ autoPlaying: false, showPanel: true, ...props }) });
  const stopped = markup({}).html;
  assert.match(stopped, /role="dialog" aria-label="Sentence settings"/);
  assert.match(stopped, /<\/svg> Start auto-play<\/button>/);
  assert.doesNotMatch(stopped, /Stop auto-play|Resume/);
  const running = markup({ autoPlaying: true }).html;
  assert.match(running, /<\/svg> Stop auto-play<\/button>/);
  assert.doesNotMatch(running, /Start auto-play|Resume/);
  const paused = markup({ autoPlaying: true, paused: true }).html;
  assert.match(paused, /<\/svg> Resume<\/button>.*<\/svg> Stop auto-play<\/button>/s);
});

test('the panel holds the voice, its speed, auto-play\'s settings, and the picture when the sentence takes one', () => {
  const panel = sentenceControls({ showPanel: true, onAttachImage: noop, onPasteImage: noop });
  for (const section of ['Voice', 'Auto-play', 'Picture']) assert.match(panel, new RegExp(`>${section}</div>`));
  assert.match(panel, /role="group"/, 'Natural, Clear and Casual');
  assert.match(panel, /title="Voice speed for sentence playback"/);
  assert.match(panel, /<\/svg>Attach image<\/button>/);
  assert.match(sentenceControls({ showPanel: true, onAttachImage: noop, hasImage: true }), /<\/svg>Replace image<\/button>/);
  assert.match(panel, /<\/svg> Paste<\/button>/);
  assert.doesNotMatch(sentenceControls({ showPanel: true }), />Picture</, 'an unsaved example takes no picture');
});

test('the Clear/Casual switch renders the same with a replay handler', () => {
  const toggle = (markup: string) => markup.match(/<div[^>]*role="group"[^>]*>.*?<\/div>/)?.[0];
  assert.ok(toggle(sentenceControls({ showPanel: true })));
  assert.equal(toggle(sentenceControls({ showPanel: true, onStyleClicked: noop })), toggle(sentenceControls({ showPanel: true })));
});

test('the panel\'s Duration stands still while auto-play is paused', () => {
  const panel = sentenceControls({ showPanel: true, paused: true, countdownFrozenMs: 125_000 });
  assert.match(panel, /Duration<\/span>2:05<\/button>/);
});

test('word cards\' example auto-play button is a Stop square while it runs', () => {
  const controls = (examplesPlaying: boolean) => renderToStaticMarkup(createElement(WordPlaybackControls, {
    countdownStartedAt: null, timerMinutes: 20, onCycleTimer: noop, slideshowPlaying: false, slideSpeed: 2000,
    onCycleSpeed: noop, onToggleSlideshow: noop, examplesPlaying, repeats: 3, onCycleRepeats: noop, gap: 2000,
    onCycleGap: noop, onToggleExamples: noop,
  }));
  const running = controls(true).match(/<button[^>]*title="Stop auto-play \(Space\)"[^>]*>(.*?)<\/button>/);
  assert.ok(running);
  assert.match(running[1], /lucide-square/);
  assert.doesNotMatch(running[1], /lucide-pause/);
  const idle = controls(false).match(/<button[^>]*title="Auto-play the first two examples of each card \(on a phrase card, the phrase\)"[^>]*>(.*?)<\/button>/);
  assert.ok(idle);
  assert.match(idle[1], /lucide-audio-lines/);
});

test('the countdown shows the preset while stopped, the time left while running, and frozen time while paused', () => {
  const countdown = (props: ComponentProps<typeof AutoPlayCountdown>) => renderToStaticMarkup(createElement(AutoPlayCountdown, props));
  assert.equal(countdown({ deadline: null, frozenRemainingMs: null, minutes: 20 }), '20m');
  assert.equal(countdown({ deadline: null, frozenRemainingMs: 65_000, minutes: 20 }), '1:05');
  assert.equal(countdown({ deadline: null, frozenRemainingMs: 0, minutes: 20 }), '0:00');
  assert.equal(countdown({ deadline: Date.now() + 90_000, frozenRemainingMs: null, minutes: 20 }), '1:30');
  assert.equal(countdown({ deadline: Date.now() - 5_000, frozenRemainingMs: null, minutes: 20 }), '0:00', 'never below zero');
});

test('during auto-play a tap on blank space, E and Space pause or resume auto-play; without it Space starts it', () => {
  const item = { data: { id: 'sentence-1', text: 'A sentence to read.' } } as unknown as StoredItem;
  let autoPlaying = true;
  const calls: string[] = [];
  let playback: ReturnType<typeof useSentencePlayback> | undefined;
  const Probe = () => {
    playback = useSentencePlayback({
      currentSentenceRef: { current: item },
      sentenceItemsRef: { current: [item] },
      currentGroupIndexRef: { current: 0 },
      isSentenceAutoPlayingRef: { get current() { return autoPlaying; } },
      stopAutoPlay: () => calls.push('stop'),
      startAutoPlay: () => calls.push('start'),
      autoPlayRef: { current: { togglePause: () => calls.push('toggle-pause') } },
      setCurrentGroupIndex: noop,
      setCurrentItemIndex: noop,
      onListened: noop,
    });
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  assert.ok(playback);
  playback.toggleSentencePlayback();
  playback.readCurrentSentence();
  playback.handleSpace();
  assert.deepEqual(calls, ['toggle-pause', 'toggle-pause', 'toggle-pause'], 'auto-play keeps running underneath');

  autoPlaying = false;
  calls.length = 0;
  playback.handleSpace();
  assert.deepEqual(calls, ['start'], 'with nothing playing, Space starts auto-play');
});
