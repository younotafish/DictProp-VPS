import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SpeechStyleToggle } from '../../components/SpeechStyleToggle.tsx';
import { setTtsStyle } from '../../services/ttsSettings.ts';

const buttons = (markup: string) => [...markup.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>([^<]*)<\/button>/g)]
  .map(([tag, pressed, label]) => ({ tag, pressed: pressed === 'true', label }));

test('the speech style toggle offers Natural, Clear and Casual, Natural first, with the current style pressed', () => {
  // No storage in node: the device starts on the default, Natural.
  let markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.match(markup, /role="group" aria-label="Speech style"/);
  assert.deepEqual(buttons(markup).map(({ label, pressed }) => [label, pressed]), [
    ['Natural', true], ['Clear', false], ['Casual', false],
  ]);

  setTtsStyle('clear');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [false, true, false]);
  setTtsStyle('casual');
  markup = renderToStaticMarkup(createElement(SpeechStyleToggle));
  assert.deepEqual(buttons(markup).map(({ pressed }) => pressed), [false, false, true]);
  setTtsStyle('natural');
});

test('the three buttons stay compact on a phone: narrow padding below the sm breakpoint, the old padding above it', () => {
  for (const { tag } of buttons(renderToStaticMarkup(createElement(SpeechStyleToggle)))) {
    assert.match(tag, /\bpx-1\.5\b/);
    assert.match(tag, /\bsm:px-2\.5\b/);
    assert.match(tag, /\btext-xs\b/);
    assert.match(tag, /type="button"/);
  }
});
