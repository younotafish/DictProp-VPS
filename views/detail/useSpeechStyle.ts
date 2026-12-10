import { useEffect, useState } from 'react';
import { getTtsStyle, getVoiceSource, subscribeTtsStyle, subscribeVoiceSource } from '../../services/ttsSettings';

/** The current speech style (Natural, Clear or Casual), so audio warm-ups run again in the voice a switch selects. */
export function useSpeechStyle() {
  const [speechStyle, setSpeechStyle] = useState(getTtsStyle);
  useEffect(() => subscribeTtsStyle(setSpeechStyle), []);
  return speechStyle;
}

/** The current voice source (Original or a TTS style), so audio warm-ups fetch a recording or a clip to match. */
export function useVoiceSource() {
  const [voiceSource, setVoiceSource] = useState(getVoiceSource);
  useEffect(() => subscribeVoiceSource(setVoiceSource), []);
  return voiceSource;
}
