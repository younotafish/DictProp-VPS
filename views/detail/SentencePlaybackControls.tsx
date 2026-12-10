import { ClipboardPaste, Image as ImageIcon, ImagePlus, Pause, Play, Settings2, Square, X } from 'lucide-react';
import { SpeechStyleToggle } from '../../components/SpeechStyleToggle';
import { PlaybackSpeedToggle } from '../../components/PlaybackSpeedToggle';
import { AutoPlayCountdown } from '../../components/AutoPlayCountdown';
import type { TtsStyle, VoiceSource } from '../../services/ttsSettings';
import type { PlaybackState } from '../../services/neuralTts';

interface SentencePlaybackControlsProps {
  /** Natural, Clear or Casual, remembered on the sentence under review. */
  onSpeechStyleChange: (style: TtsStyle) => void;
  /** A click that changed the style (or the source, away from Original), with what was playing before it, inside the click (see SpeechStyleToggle). */
  onStyleClicked?: (style: TtsStyle, before: PlaybackState) => void;
  /** A click on Original that changed the source, with what was playing before it, inside the click (see SpeechStyleToggle). */
  onSourceClicked?: (source: VoiceSource, before: PlaybackState) => void;
  autoPlaying: boolean;
  /** Auto-play is paused (something else spoke, or a pause control): the panel offers Resume. */
  paused?: boolean;
  /** Opens or closes the settings panel. */
  onSettingsButton: () => void;
  showPanel: boolean;
  onClosePanel: () => void;
  /** Starts auto-play from the panel. */
  onStart: () => void;
  /** Resumes paused auto-play. */
  onResume?: () => void;
  /** When the running countdown began, moved on by the time spent paused; null while stopped or paused. */
  countdownStartedAt: number | null;
  /** The time left while paused, standing still. */
  countdownFrozenMs?: number | null;
  timerMinutes: number;
  onCycleTimer: () => void;
  repeats: number;
  onCycleRepeats: () => void;
  /** Milliseconds of silence between reads. */
  gap: number;
  onCycleGap: () => void;
  onStop: () => void;
  /** Opens the attach-image panel; without it (an unsaved example) the panel has no Picture row. */
  onAttachImage?: () => void;
  /** Attaches the image on the system clipboard. */
  onPasteImage?: () => void;
  hasImage?: boolean;
}

const SECTION_LABEL = 'text-[11px] font-semibold uppercase tracking-wide text-slate-400';
const CELL = 'min-w-0 rounded-lg bg-slate-100 px-2 py-2 text-center text-xs font-semibold text-slate-600 hover:bg-slate-200';

/**
 * Sentence review's one floating settings button and its panel: the voice (Original, Natural, Clear, Casual) and its speed,
 * auto-play (Start, or Resume and Stop, and its Duration, Repeats and Interval), and the sentence's picture. A tap on
 * the button only opens or closes the panel; it never starts auto-play. While auto-play runs the button is green.
 * The 44 px button sits 4 px above the lesson row's buttons and tops out 8 px below the notices and the search button,
 * and the panel opens above the search button, at any safe-area inset (test/client/card-float-geometry.test.ts).
 */
export function SentencePlaybackControls({
  onSpeechStyleChange, onStyleClicked, onSourceClicked, autoPlaying, paused = false, onSettingsButton, showPanel, onClosePanel, onStart,
  onResume, countdownStartedAt, countdownFrozenMs = null, timerMinutes, onCycleTimer, repeats, onCycleRepeats, gap,
  onCycleGap, onStop, onAttachImage, onPasteImage, hasImage = false,
}: SentencePlaybackControlsProps) {
  const pausedAutoPlay = autoPlaying && paused;
  const label = pausedAutoPlay ? 'Settings (auto-play paused)' : autoPlaying ? 'Settings (auto-play on)' : 'Settings';
  return (
    <div className="fixed bottom-[max(2.75rem,calc(env(safe-area-inset-bottom)+2.25rem))] right-4 z-[80] flex items-center gap-2">
      <div className="relative shrink-0">
        {showPanel && (
          <div role="dialog" aria-label="Sentence settings" className="absolute bottom-[6.75rem] right-0 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">Settings</span>
              <button type="button" onClick={onClosePanel} className="w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-600" title="Close settings" aria-label="Close settings">
                <X size={16} />
              </button>
            </div>

            <div className="mb-3">
              <div className={`${SECTION_LABEL} mb-1.5`}>Voice</div>
              <div className="flex items-center justify-between gap-2">
                <SpeechStyleToggle className="shrink-0 border border-slate-200" onChange={onSpeechStyleChange} onStyleClicked={onStyleClicked} onSourceClicked={onSourceClicked} />
                <PlaybackSpeedToggle className="bg-slate-100" />
              </div>
            </div>

            <div className="mb-3 border-t border-slate-100 pt-3">
              <div className={`${SECTION_LABEL} mb-1.5`}>Auto-play</div>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={onCycleTimer} className={CELL} title="Auto-play duration">
                  <span className="block text-[10px] font-medium text-slate-400">Duration</span>
                  <AutoPlayCountdown
                    deadline={countdownStartedAt === null ? null : countdownStartedAt + timerMinutes * 60_000}
                    frozenRemainingMs={countdownFrozenMs}
                    minutes={timerMinutes}
                  />
                </button>
                <button type="button" onClick={onCycleRepeats} className={CELL} title="Times each sentence is read">
                  <span className="block text-[10px] font-medium text-slate-400">Repeats</span>
                  ×{repeats}
                </button>
                <button type="button" onClick={onCycleGap} className={CELL} title="Gap between reads">
                  <span className="block text-[10px] font-medium text-slate-400">Interval</span>
                  {gap / 1000}s
                </button>
              </div>
              {!autoPlaying ? (
                <button type="button" onClick={onStart} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
                  <Play size={15} /> Start auto-play
                </button>
              ) : (
                <div className="mt-2 flex gap-2">
                  {pausedAutoPlay && (
                    <button type="button" onClick={onResume} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
                      <Play size={15} /> Resume
                    </button>
                  )}
                  <button type="button" onClick={onStop} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-100">
                    <Square size={13} /> Stop auto-play
                  </button>
                </div>
              )}
            </div>

            {onAttachImage && (
              <div className="border-t border-slate-100 pt-3">
                <div className={`${SECTION_LABEL} mb-1.5`}>Picture</div>
                <div className="flex gap-2">
                  <button type="button" onClick={onAttachImage} className="flex flex-1 items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200">
                    {hasImage ? <ImageIcon size={16} /> : <ImagePlus size={16} />}
                    {hasImage ? 'Replace image' : 'Attach image'}
                  </button>
                  {onPasteImage && (
                    <button type="button" onClick={onPasteImage} className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200" title="Paste the image on the clipboard">
                      <ClipboardPaste size={15} /> Paste
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={onSettingsButton}
          className={`relative w-11 h-11 rounded-full shadow-lg flex items-center justify-center transition-all ${
            autoPlaying
              ? 'bg-emerald-500 text-white hover:bg-emerald-600'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
          title={label}
          aria-label={label}
          aria-expanded={showPanel}
        >
          <Settings2 size={20} />
          {pausedAutoPlay && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-white text-emerald-600 shadow">
              <Pause size={10} fill="currentColor" />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
