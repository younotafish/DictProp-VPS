// ── Speech style: natural (tuned MiMo voice) · clear (crisp MiMo) · casual (reduced, mumbled) ───────
// A persisted GLOBAL choice of which cached track to play. Every play site routes through this engine,
// so the one toggle governs word review, sentence review, and the global-search popup at once. Each
// style's cache voice tokens are in services/audio/voices.ts; every style's clips have word timings.
export type TtsStyle = 'natural' | 'clear' | 'casual';
export const TTS_STYLES: readonly TtsStyle[] = ['natural', 'clear', 'casual'];
const isTtsStyle = (value: unknown): value is TtsStyle => TTS_STYLES.includes(value as TtsStyle);
// The choice since Natural came. A device without it takes its choice from before (`tts_style`, Clear or Casual) once:
// Casual stays Casual, and Clear, the old default, becomes Natural, as does no choice. From then on the choice is read
// from here alone, so a Clear picked afterwards sticks.
const TTS_STYLE_KEY = 'tts_style_v2';
const LEGACY_TTS_STYLE_KEY = 'tts_style';
/** The style a device starts with: its stored choice, else the one from before Natural, moved (and stored). */
export const initialTtsStyle = (storage: Pick<Storage, 'getItem' | 'setItem'>): TtsStyle => {
  const stored = storage.getItem(TTS_STYLE_KEY);
  if (isTtsStyle(stored)) return stored;
  const moved: TtsStyle = storage.getItem(LEGACY_TTS_STYLE_KEY) === 'casual' ? 'casual' : 'natural';
  try { storage.setItem(TTS_STYLE_KEY, moved); } catch { /* best effort: moved again next launch */ }
  return moved;
};
// Read like the rate below: with storage blocked, touching localStorage throws, and this runs on import.
let style: TtsStyle = (() => {
  try { return initialTtsStyle(localStorage); } catch { return 'natural'; }
})();
const styleListeners = new Set<(value: TtsStyle) => void>();

export const getTtsStyle = () => style;
export const subscribeTtsStyle = (callback: (value: TtsStyle) => void) => {
  styleListeners.add(callback);
  callback(style);
  return () => { styleListeners.delete(callback); };
};
export const setTtsStyle = (value: TtsStyle) => {
  if (value === style) return;
  style = value;
  try { localStorage.setItem(TTS_STYLE_KEY, value); } catch { /* best effort */ }
  styleListeners.forEach(callback => callback(value));
};

// A style the user picks by clicking Natural, Clear or Casual (SpeechStyleToggle, wherever it is), as against the voice a
// sentence switches to as it comes up. Sentence auto-play plans its preload again from each one.
const choiceListeners = new Set<(value: TtsStyle) => void>();
export const subscribeTtsStyleChosen = (callback: (value: TtsStyle) => void) => {
  choiceListeners.add(callback);
  return () => { choiceListeners.delete(callback); };
};
/** Set the style the user picked: as setTtsStyle, and when it changes the style, tell subscribeTtsStyleChosen too. */
export const chooseTtsStyle = (value: TtsStyle) => {
  if (value === style) return;
  setTtsStyle(value);
  choiceListeners.forEach(callback => callback(value));
};

// ── Voice source: a sentence's own recording, or one of the TTS styles above ─────────────────────
// A persisted GLOBAL choice, alongside the style: 'original' (the default) plays a sentence's own
// recording where it has one (a RedNote line's clip); 'tts' reads every sentence in the style above
// instead. It governs only sentences that carry a recording — everything else sounds the same either
// way — and the speech engine is the one place that applies it, so every play site follows the one
// switch (SpeechStyleToggle shows it as the Original button beside Natural, Clear and Casual).
export type VoiceSource = 'original' | 'tts';
const VOICE_SOURCE_KEY = 'voice_source';
// Read like the rate below: with storage blocked, touching localStorage throws, and this runs on import.
let voiceSource: VoiceSource = (() => {
  try { return localStorage.getItem(VOICE_SOURCE_KEY) === 'tts' ? 'tts' : 'original'; } catch { return 'original'; }
})();
const voiceSourceListeners = new Set<(value: VoiceSource) => void>();

export const getVoiceSource = () => voiceSource;
export const subscribeVoiceSource = (callback: (value: VoiceSource) => void) => {
  voiceSourceListeners.add(callback);
  callback(voiceSource);
  return () => { voiceSourceListeners.delete(callback); };
};
export const setVoiceSource = (value: VoiceSource) => {
  if (value === voiceSource) return;
  voiceSource = value;
  try { localStorage.setItem(VOICE_SOURCE_KEY, value); } catch { /* best effort */ }
  voiceSourceListeners.forEach(callback => callback(value));
};

// A source the user picks by clicking Original, or a style while Original was on (SpeechStyleToggle, wherever
// it is), as against a programmatic setVoiceSource. Sentence auto-play plans its preload again from each one.
const voiceSourceChoiceListeners = new Set<(value: VoiceSource) => void>();
export const subscribeVoiceSourceChosen = (callback: (value: VoiceSource) => void) => {
  voiceSourceChoiceListeners.add(callback);
  return () => { voiceSourceChoiceListeners.delete(callback); };
};
/** Set the source the user picked: as setVoiceSource, and when it changes the source, tell subscribeVoiceSourceChosen too. */
export const chooseVoiceSource = (value: VoiceSource) => {
  if (value === voiceSource) return;
  setVoiceSource(value);
  voiceSourceChoiceListeners.forEach(callback => callback(value));
};

// ── Playback speed: adjustable voice rate for example sentences ────────────────
// A persisted GLOBAL playback rate for the cached-clip (<audio>) path — i.e. the example-sentence
// voice. Cached clips should play at their authored rate by default, so the default is 1.0×; it's
// adjustable up to 2×. Applied at the one shared <audio> element (see playUrl) with preservesPitch,
// so a faster rate speeds up the speech WITHOUT raising the pitch. Like the style toggle, it's a
// single global value routed through this engine, so one control governs word review, sentence
// review, and the search popup at once. Word reads (speakWord → system voice) are left at their own
// natural rate — the complaint is sentence playback.
export const RATE_PRESETS = [1.0, 1.1, 1.3, 1.5, 1.75, 2.0] as const;
const DEFAULT_RATE = 1.0;
const RATE_KEY = 'tts_rate';
const clampRate = (value: number) => Math.min(2, Math.max(1, value));
let rate = (() => {
  try {
    const value = Number(localStorage.getItem(RATE_KEY));
    return Number.isFinite(value) && value > 0 ? clampRate(value) : DEFAULT_RATE;
  } catch { return DEFAULT_RATE; }
})();
const rateListeners = new Set<(value: number) => void>();
export const getPlaybackRate = () => rate;
export const subscribePlaybackRate = (callback: (value: number) => void) => {
  rateListeners.add(callback);
  callback(rate);
  return () => { rateListeners.delete(callback); };
};
export const setPlaybackRate = (value: number) => {
  const next = clampRate(value);
  if (next === rate) return;
  rate = next;
  try { localStorage.setItem(RATE_KEY, String(next)); } catch { /* best effort */ }
  rateListeners.forEach(callback => callback(next));
};
