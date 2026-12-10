import React, { useEffect, useState } from 'react';
import {
  chooseTtsStyle, chooseVoiceSource, getTtsStyle, getVoiceSource, subscribeTtsStyle, subscribeVoiceSource,
  type TtsStyle, type VoiceSource,
} from '../services/ttsSettings';
import { getPlaybackState, type PlaybackState } from '../services/neuralTts';

/** The three TTS speech styles, Natural first, with their labels and what each sounds like. */
const STYLE_OPTIONS: ReadonlyArray<readonly [TtsStyle, string, string]> = [
  ['natural', 'Natural', 'Natural: relaxed, natural everyday speech'],
  ['clear', 'Clear', 'Clear: crisp, fully-articulated pronunciation'],
  ['casual', 'Casual', 'Casual: fast, reduced, mumbled everyday speech'],
];

/**
 * Shared voice switch: Original beside Natural · Clear · Casual. Original (the default) is a sentence's
 * own recording, where it has one — a RedNote line's clip; a click on a style chooses the TTS source in
 * that style, and a click on Original chooses the recording again. Both choices are global and persisted
 * (services/ttsSettings.ts), and every play site routes through the engine, so the one switch governs
 * word review, sentence review, and the global-search popup at once. Sentence review can also use
 * `onChange` to retain a style choice on the sentence itself. Render it anywhere; all instances stay in
 * sync via subscribeTtsStyle and subscribeVoiceSource.
 * `onStyleClicked` hears a click that changes what would play — the style, or the source away from
 * Original to the style clicked — with what was playing before it, still inside the click so a replay may
 * start there (iOS plays only from a gesture); the engine itself just stops what was playing. Such a
 * click is the user's choice (chooseTtsStyle), so sentence auto-play plans its preload again whichever
 * switch it was. `onSourceClicked` is the same for a click on Original that changes the source.
 */
export const SpeechStyleToggle: React.FC<{
  className?: string;
  onChange?: (style: TtsStyle) => void;
  onStyleClicked?: (style: TtsStyle, before: PlaybackState) => void;
  onSourceClicked?: (source: VoiceSource, before: PlaybackState) => void;
}> = ({ className = '', onChange, onStyleClicked, onSourceClicked }) => {
  const [style, setStyle] = useState<TtsStyle>(getTtsStyle());
  useEffect(() => subscribeTtsStyle(setStyle), []);
  const [source, setSource] = useState<VoiceSource>(getVoiceSource());
  useEffect(() => subscribeVoiceSource(setSource), []);

  const buttonClass = (pressed: boolean) => `px-1.5 sm:px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
    pressed ? 'bg-indigo-500 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
  }`;

  const opt = (value: TtsStyle, label: string, title: string) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        const before = getPlaybackState();
        // A style click chooses the TTS source too: from Original it changes what plays even when the
        // style itself is the one already on.
        const changed = value !== getTtsStyle() || getVoiceSource() !== 'tts';
        chooseVoiceSource('tts');
        chooseTtsStyle(value);
        onChange?.(value);
        if (changed) onStyleClicked?.(value, before);
      }}
      aria-pressed={source === 'tts' && style === value}
      title={title}
      key={value}
      className={buttonClass(source === 'tts' && style === value)}
    >
      {label}
    </button>
  );

  return (
    <div
      className={`inline-flex items-center gap-0.5 rounded-full bg-slate-100 p-0.5 ${className}`}
      title="Speech style"
      role="group"
      aria-label="Speech style"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          const before = getPlaybackState();
          const changed = getVoiceSource() !== 'original';
          chooseVoiceSource('original');
          if (changed) onSourceClicked?.('original', before);
        }}
        aria-pressed={source === 'original'}
        title="Original: the sentence's own recording, where it has one"
        className={buttonClass(source === 'original')}
      >
        Original
      </button>
      {STYLE_OPTIONS.map(([value, label, title]) => opt(value, label, title))}
    </div>
  );
};
