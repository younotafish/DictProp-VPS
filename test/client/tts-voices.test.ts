import assert from 'node:assert/strict';
import test from 'node:test';
import { STYLE_VOICES } from '../../services/audio/voices.ts';

test('each style plays and generates its own cache voice; Natural falls back to the Clear clip and generates only that', () => {
  assert.deepEqual(STYLE_VOICES.natural, { play: ['mimo-natural-v1', 'Mia'], generate: 'Mia' });
  assert.deepEqual(STYLE_VOICES.clear, { play: ['Mia'], generate: 'Mia' });
  assert.deepEqual(STYLE_VOICES.casual, { play: ['casual'], generate: 'casual' });
});
