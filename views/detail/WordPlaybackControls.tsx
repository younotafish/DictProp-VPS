import { AudioLines, Pause, Play, Square } from 'lucide-react';
import { SpeechStyleToggle } from '../../components/SpeechStyleToggle';
import { PlaybackSpeedToggle } from '../../components/PlaybackSpeedToggle';
import { AutoPlayCountdown } from '../../components/AutoPlayCountdown';
import type { TtsStyle } from '../../services/ttsSettings';
import type { PlaybackState } from '../../services/neuralTts';

interface WordPlaybackControlsProps {
  /** When the running countdown began, moved on by the time spent paused; null while stopped or paused. */
  countdownStartedAt: number | null;
  /** The time left while example auto-play is paused, standing still. */
  countdownFrozenMs?: number | null;
  timerMinutes: number;
  onCycleTimer: () => void;
  /** The word slideshow (Space) is running. */
  slideshowPlaying: boolean;
  /** Milliseconds each slide shows. */
  slideSpeed: number;
  onCycleSpeed: () => void;
  onToggleSlideshow: () => void;
  /** Example auto-play, reading each card's example sentences, is running. */
  examplesPlaying: boolean;
  repeats: number;
  onCycleRepeats: () => void;
  /** Milliseconds of silence between reads. */
  gap: number;
  onCycleGap: () => void;
  onToggleExamples: () => void;
  /** A click on Natural, Clear or Casual that changed the style, with what was playing before it, inside the click. */
  onStyleClicked?: (style: TtsStyle, before: PlaybackState) => void;
}

/** The word card's floating playback cluster: voice settings, the auto-play timer, and the two auto-play modes with their settings. */
export function WordPlaybackControls({
  countdownStartedAt, countdownFrozenMs = null, timerMinutes, onCycleTimer, slideshowPlaying, slideSpeed, onCycleSpeed,
  onToggleSlideshow, examplesPlaying, repeats, onCycleRepeats, gap, onCycleGap, onToggleExamples, onStyleClicked,
}: WordPlaybackControlsProps) {
  return (
    <div className="fixed bottom-[max(1.5rem,env(safe-area-inset-bottom))] right-6 z-[60] flex max-w-[calc(100vw-3rem)] flex-wrap items-center justify-end gap-2">
      {/* Natural · Clear · Casual speech style (global) — sits with the playback controls. */}
      <SpeechStyleToggle className="bg-white shadow-lg border border-slate-200" onStyleClicked={onStyleClicked} />
      {/* Voice speed (global): default 1×, up to 2×. Distinct from the "Speed per slide" pill below. */}
      <PlaybackSpeedToggle className="bg-white shadow-lg border border-slate-200" />
      <button
        onClick={onCycleTimer}
        className="bg-white text-slate-600 text-sm font-bold px-3 py-2 rounded-full shadow-lg border border-slate-200 hover:bg-slate-50 transition-colors"
        title="Auto-play duration"
      >
        <AutoPlayCountdown
          deadline={countdownStartedAt === null ? null : countdownStartedAt + timerMinutes * 60_000}
          frozenRemainingMs={countdownFrozenMs}
          minutes={timerMinutes}
        />
      </button>
      {slideshowPlaying && (
        <button
          onClick={onCycleSpeed}
          className="bg-white text-slate-600 text-sm font-bold px-3 py-2 rounded-full shadow-lg border border-slate-200 hover:bg-slate-50 transition-colors"
          title="Speed per slide"
        >
          {slideSpeed / 1000}s
        </button>
      )}
      {examplesPlaying && (
        <button
          onClick={onCycleRepeats}
          className="bg-white text-slate-600 text-sm font-bold px-3 py-2 rounded-full shadow-lg border border-slate-200 hover:bg-slate-50 transition-colors"
          title="Times each sentence is read"
        >
          ×{repeats}
        </button>
      )}
      {examplesPlaying && (
        <button
          onClick={onCycleGap}
          className="bg-white text-slate-600 text-sm font-bold px-3 py-2 rounded-full shadow-lg border border-slate-200 hover:bg-slate-50 transition-colors"
          title="Gap between reads"
        >
          {gap / 1000}s gap
        </button>
      )}
      <button
        onClick={onToggleExamples}
        className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center transition-all ${
          examplesPlaying
            ? 'bg-emerald-500 text-white hover:bg-emerald-600'
            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
        }`}
        title={examplesPlaying
          ? 'Stop auto-play (Space)'
          : 'Auto-play the first two examples of each card (on a phrase card, the phrase)'}
      >
        {examplesPlaying ? <Square size={18} fill="currentColor" /> : <AudioLines size={20} />}
      </button>
      <button
        onClick={onToggleSlideshow}
        className={`w-12 h-12 rounded-full shadow-lg flex items-center justify-center transition-all ${
          slideshowPlaying
            ? 'bg-violet-500 text-white hover:bg-violet-600'
            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
        }`}
        title={slideshowPlaying ? 'Pause (Space)' : 'Auto-play (Space)'}
      >
        {slideshowPlaying ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
      </button>
    </div>
  );
}
