import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeAudioElement, FakeTtsServer, IPHONE_USER_AGENT, installFakeMedia, until } from '../support/audio/fakeMedia.ts';

// An iPhone, so a cache miss goes straight to the system voice. No IndexedDB: clips come from the server.
const media = installFakeMedia({ userAgent: IPHONE_USER_AGENT });
const server = new FakeTtsServer();
server.install();

const engine = await import('../../services/neuralTts.ts');
const { ttsKey } = await import('../../services/api/tts.ts');
const { setTtsStyle } = await import('../../services/ttsSettings.ts');
// The Clear voice's clips (Mia), as in tts-player.test.ts.
setTtsStyle('clear');

const RECORDING = '/rednote-audio/betty-ep01/01.mp3';
let sentences = 0;
/** A sentence no earlier case has played, so nothing is cached in memory for it yet; `cached` gives it a server clip. */
const sentence = async (cached: boolean): Promise<string> => {
  const text = `Original audio sentence ${++sentences} reads aloud.`;
  if (cached) server.clips.set(await ttsKey(text, 'Mia'), new Blob([new Uint8Array(16)], { type: 'audio/mpeg' }));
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

// The fake element can't refuse one source and allow another, so a recording that can't start is made by
// refusing play() for the recording's path alone; TTS clips (blob: URLs) still play.
const realPlay = FakeAudioElement.prototype.play;
const refuseRecordings = () => {
  FakeAudioElement.prototype.play = function (this: FakeAudioElement) {
    if (this.src.startsWith('/rednote-audio/')) return Promise.reject(new Error('the recording cannot be played'));
    return realPlay.call(this);
  };
};

test.beforeEach(() => {
  engine.stopCurrent();
  FakeAudioElement.playPolicy = 'allow';
});
test.afterEach(() => { FakeAudioElement.prototype.play = realPlay; });

test('a sentence with a recording plays the recording, though a TTS clip of it exists too', async () => {
  const text = await sentence(true);
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });
  assert.deepEqual(engine.getPlaybackState(), { text, status: 'loading' });

  const el = media.element();
  await until(() => el.src === RECORDING && !el.paused, 'the recording is playing, not a blob: clip');
  el.startPlaying();
  assert.equal(engine.getPlaybackState().status, 'playing');
  assert.equal(server.generated.filter(item => item.text === text).length, 0, 'no TTS generation was asked for');

  el.finish();
  assert.deepEqual(callbacks.heard, ['end'], 'the recording’s end is the read’s end');
  assert.deepEqual(engine.getPlaybackState(), { text: null, status: 'idle' });
});

test('a recording that cannot start falls back to the sentence’s TTS clip', async () => {
  refuseRecordings();
  const text = await sentence(true);
  const callbacks = reads();
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING, ...callbacks });

  const el = media.element();
  await until(() => el.src.startsWith('blob:') && !el.paused, 'the TTS clip plays instead');
  el.loadMetadata(4);
  el.startPlaying();
  assert.equal(engine.getPlaybackState().status, 'playing');
  el.finish();
  assert.deepEqual(callbacks.heard, ['end']);
});

test('a recording that cannot start, with no TTS clip either, falls back to the system voice', async () => {
  refuseRecordings();
  const text = await sentence(false);
  engine.speakNatural(text, { allowDownload: true, audioUrl: RECORDING });
  await until(() => media.synth.spoken.some(utterance => utterance.text === text), 'the system voice reads the sentence');
  assert.equal(engine.getPlaybackState().text, text);
});
