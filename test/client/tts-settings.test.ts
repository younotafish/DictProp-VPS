import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryStorage } from '../support/memory-storage.ts';

type TtsSettings = typeof import('../../services/ttsSettings.ts');

// The module reads the stored values when it loads, so every case loads its own instance over its own storage.
let instance = 0;
const loadWith = async (storage: Storage | 'blocked'): Promise<TtsSettings> => {
  if (storage === 'blocked') {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('The operation is insecure.', 'SecurityError'); },
    });
  } else {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  }
  return await import(`../../services/ttsSettings.ts?instance=${++instance}`) as TtsSettings;
};
const storageWith = (values: Record<string, string>) => {
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(values)) storage.setItem(key, value);
  return storage as unknown as Storage;
};

test.after(() => { Reflect.deleteProperty(globalThis, 'localStorage'); });

test('the speech style defaults to natural; the choice from before Natural moves once: casual stays, clear becomes natural', async () => {
  const cases: Array<[Record<string, string>, string]> = [
    [{}, 'natural'],
    [{ tts_style: 'clear' }, 'natural'],
    [{ tts_style: 'casual' }, 'casual'],
    [{ tts_style: 'mumbled' }, 'natural'],
  ];
  for (const [values, expected] of cases) {
    const storage = storageWith(values);
    assert.equal((await loadWith(storage)).getTtsStyle(), expected, JSON.stringify(values));
    assert.equal(storage.getItem('tts_style_v2'), expected, 'the moved choice is stored, so it moves only once');
  }
});

test('after the move, a stored choice is read from its own key: an explicit clear sticks', async () => {
  const storage = storageWith({ tts_style: 'clear' });
  const settings = await loadWith(storage);
  assert.equal(settings.getTtsStyle(), 'natural');
  settings.chooseTtsStyle('clear');
  assert.equal((await loadWith(storage)).getTtsStyle(), 'clear', 'the next launch keeps clear');
  assert.equal((await loadWith(storageWith({ tts_style: 'casual', tts_style_v2: 'natural' }))).getTtsStyle(), 'natural');
  assert.equal((await loadWith(storageWith({ tts_style_v2: 'bogus', tts_style: 'casual' }))).getTtsStyle(), 'casual');
});

test('a new speech style is stored and announced once', async () => {
  const storage = storageWith({});
  const settings = await loadWith(storage);
  const heard: string[] = [];
  const unsubscribe = settings.subscribeTtsStyle(style => heard.push(style));
  assert.deepEqual(heard, ['natural'], 'a subscriber hears the current style at once');
  settings.setTtsStyle('casual');
  settings.setTtsStyle('casual');
  assert.deepEqual(heard, ['natural', 'casual']);
  assert.equal(storage.getItem('tts_style_v2'), 'casual');
  unsubscribe();
  settings.setTtsStyle('clear');
  assert.deepEqual(heard, ['natural', 'casual'], 'an unsubscribed listener hears nothing more');
});

test('a style the user picks is set and announced as a choice; one set otherwise, or picked again, is not', async () => {
  const storage = storageWith({});
  const settings = await loadWith(storage);
  const styles: string[] = [];
  const chosen: string[] = [];
  settings.subscribeTtsStyle(style => styles.push(style));
  const unsubscribe = settings.subscribeTtsStyleChosen(style => chosen.push(style));
  settings.chooseTtsStyle('casual');
  settings.chooseTtsStyle('casual');
  settings.setTtsStyle('clear');
  assert.deepEqual(chosen, ['casual'], 'only the pick that changed the style');
  assert.deepEqual(styles, ['natural', 'casual', 'clear']);
  assert.equal(storage.getItem('tts_style_v2'), 'clear');
  unsubscribe();
  settings.chooseTtsStyle('casual');
  assert.deepEqual(chosen, ['casual'], 'an unsubscribed listener hears nothing more');
});

test('a stored rate is kept within 1x to 2x, and an unreadable one falls back to 1x', async () => {
  const rateFrom = async (stored: string) => (await loadWith(storageWith({ tts_rate: stored }))).getPlaybackRate();
  assert.equal(await rateFrom('1.5'), 1.5);
  assert.equal(await rateFrom('3'), 2);
  assert.equal(await rateFrom('0.5'), 1);
  assert.equal(await rateFrom('fast'), 1);
  assert.equal(await rateFrom('0'), 1);
  assert.equal(await rateFrom('-2'), 1);
  assert.equal((await loadWith(storageWith({}))).getPlaybackRate(), 1);
});

test('a new rate is clamped, stored and announced once', async () => {
  const storage = storageWith({});
  const settings = await loadWith(storage);
  const heard: number[] = [];
  settings.subscribePlaybackRate(rate => heard.push(rate));
  settings.setPlaybackRate(1.3);
  settings.setPlaybackRate(9);
  settings.setPlaybackRate(2);
  assert.deepEqual(heard, [1, 1.3, 2]);
  assert.equal(storage.getItem('tts_rate'), '2');
  assert.deepEqual([...settings.RATE_PRESETS], [1, 1.1, 1.3, 1.5, 1.75, 2]);
});

test('blocked storage leaves the defaults working', async () => {
  const settings = await loadWith('blocked');
  assert.equal(settings.getTtsStyle(), 'natural');
  assert.equal(settings.getPlaybackRate(), 1);
  settings.setTtsStyle('casual');
  settings.setPlaybackRate(1.5);
  assert.equal(settings.getTtsStyle(), 'casual', 'the choice holds for the session');
  assert.equal(settings.getPlaybackRate(), 1.5);
});
