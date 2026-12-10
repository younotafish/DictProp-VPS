import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeAudioElement, FakeTtsServer, IPHONE_USER_AGENT, installFakeMedia, until } from '../support/audio/fakeMedia.ts';

// An iPhone, so a cache miss goes straight to the system voice. No IndexedDB: clips come from the server.
const media = installFakeMedia({ userAgent: IPHONE_USER_AGENT });
const server = new FakeTtsServer();
server.install();

const engine = await import('../../services/neuralTts.ts');
const { ttsKey } = await import('../../services/api/tts.ts');
const { getVoiceSource, setTtsStyle, setVoiceSource } = await import('../../services/ttsSettings.ts');
// The Clear voice's clips (Mia), as in tts-player.test.ts.
setTtsStyle('clear');

const RECORDING = '/rednote-audio/betty-ep01/01.mp3';
let sentences = 0;
/** A sentence no earlier case has played, with a server clip in the Clear voice, so both voices could read it. */
const sentence = async (): Promise<string> => {
  const text = `Voice source sentence ${++sentences} reads aloud.`;
  server.clips.set(await ttsKey(text, 'Mia'), new Blob([new Uint8Array(16)], { type: 'audio/mpeg' }));
  return text;
};
const reads = () => {
  const heard: string[] = [];
  return {
    heard,
    onEnd: () => heard.push('end'),
    onError: () => heard.push('error'),
    onInterrupted: (reason: string) => heard.push(`interrupted: ${reason}`),
  };
};

test.beforeEach(() => {
  engine.stopCurrent();
  FakeAudioElement.playPolicy = 'allow';
});

test('the voice source starts on Original, and a sentence with a recording plays it by default', async () => {
  assert.equal(getVoiceSource(), 'original');
  const text = await sentence();
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });

  const el = media.element();
  await until(() => el.src === RECORDING && !el.paused, 'the recording is playing, not a blob: clip');
  el.startPlaying();
  el.finish();
  assert.deepEqual(callbacks.heard, ['end']);
});

test('in the TTS source a sentence with a recording plays its TTS clip instead — the recording is not a replacement', async () => {
  setVoiceSource('tts');
  const text = await sentence();
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });

  const el = media.element();
  await until(() => el.src.startsWith('blob:') && !el.paused, 'the TTS clip plays, though the caller passed a recording');
  el.loadMetadata(4);
  el.startPlaying();
  assert.equal(engine.getPlaybackState().status, 'playing');
  el.finish();
  assert.deepEqual(callbacks.heard, ['end']);
});

test('switching back to Original plays the recording again', async () => {
  setVoiceSource('original');
  const text = await sentence();
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });

  const el = media.element();
  await until(() => el.src === RECORDING && !el.paused, 'the recording is playing again');
  el.startPlaying();
  el.finish();
  assert.deepEqual(callbacks.heard, ['end']);
});

test('switching the source ends a live read, as a change of style does, so it can be replayed in the new source', async () => {
  const text = await sentence();
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });
  const el = media.element();
  await until(() => el.src === RECORDING && !el.paused, 'the recording is playing');
  el.startPlaying();
  assert.equal(engine.getPlaybackState().status, 'playing');

  setVoiceSource('tts');
  assert.deepEqual(callbacks.heard, [], 'not during the call that switches');
  await until(() => callbacks.heard.length > 0, 'the read hears why it ended');
  assert.deepEqual(callbacks.heard, ['interrupted: style-changed']);
  assert.deepEqual(engine.getPlaybackState(), { text: null, status: 'idle' });
  setVoiceSource('original');
});
