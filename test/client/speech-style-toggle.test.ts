import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SpeechStyleToggle } from '../../components/SpeechStyleToggle.tsx';
import { setTtsStyle, setVoiceSource } from '../../services/ttsSettings.ts';

const buttons = (markup: string) => [...markup.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)]
  .map(([tag, pressed, label]) => ({ tag, pressed: pressed === 'true', label }));

test('the voice toggle offers Original beside Natural, Clear and Casual, Original first, and Original is the choice until a style is picked', () => {
  // No storage in node: the device starts on the defaults, the Original source and the Natural style.
  let markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.match(markup, /role="group" aria-label="Speech style"/);
  assert.deepEqual(buttons(markup).map(({ label, pressed }) => [label, pressed]), [
    ['Original', true], ['Natural', false], ['Clear', false], ['Casual', false],
  ], 'Original is pressed: it, not a style, is what plays');

  // A programmatic style change alone (a sentence's remembered voice) does not leave Original.
  setTtsStyle('clear');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [true, false, false, false]);

  // In the TTS source the current style is the pressed one, and it follows the style.
  setVoiceSource('tts');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [false, false, true, false]);
  setTtsStyle('casual');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [false, false, false, true]);
  setTtsStyle('natural');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [false, true, false, false]);

  setVoiceSource('original');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [true, false, false, false], 'back to Original');
});

test('the four buttons stay compact on a phone: narrow padding below the sm breakpoint, the old padding above it', () => {
  for (const { tag } of buttons(renderToStaticMarkup(createElement(SpeechStyleToggle)))) {
    assert.match(tag, /\bpx-1\.5\b/);
    assert.match(tag, /\bsm:px-2\.5\b/);
    assert.match(tag, /\btext-xs\b/);
    assert.match(tag, /type="button"/);
  }
});
