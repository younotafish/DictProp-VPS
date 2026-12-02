import type { TtsStyle } from '../ttsSettings';

/**
 * Cached clips are keyed by a voice token (the casual token MUST match the server's CASUAL_STYLE, and the natural one
 * NATURAL_VOICE, in server/src/tts/cache.ts). Each speech style plays the clips of its tokens in order of preference
 * and asks the server to generate `generate`.
 *
 * Natural plays the tuned MiMo voice-design clip the Mac generates, aligns and imports through the offline audio bridge
 * (mimo-natural-v1; the server never synthesizes it), and while a sentence has none yet, its Clear clip (Mia), which is
 * the only one the server is asked to make for it.
 *
 * MiMo remains the production default while the offline replacement undergoes a blinded connected-speech
 * benchmark. Imported Qwen clips retain their immutable cache keys on the server, but the client must not prefer
 * them until a perceptual recipe is approved.
 */
export interface StyleVoices {
  /** Tokens whose clips the style plays, best first. */
  readonly play: readonly string[];
  /** The token the server generates a missing clip for. */
  readonly generate: string;
}

export const STYLE_VOICES: Readonly<Record<TtsStyle, StyleVoices>> = {
  natural: { play: ['mimo-natural-v1', 'Mia'], generate: 'Mia' },
  clear: { play: ['Mia'], generate: 'Mia' },
  casual: { play: ['casual'], generate: 'casual' },
};
