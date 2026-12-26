import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { API, authHeaders } from '@/lib/api';

/** Read something aloud in Pal's voice. Tapping the same thing again stops it. */
export function useSpeech() {
  const player = useRef<AudioPlayer | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  const stop = useCallback(() => {
    player.current?.remove();
    player.current = null;
    setPlaying(null);
  }, []);
  useEffect(() => stop, [stop]);

  const toggle = useCallback(async (path: string) => {
    const same = playing === path;
    stop();
    if (same) return;
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    const p = createAudioPlayer({ uri: API + path, headers: authHeaders() });
    player.current = p;
    setPlaying(path);
    p.addListener('playbackStatusUpdate', (st) => { if (st.didJustFinish) stop(); });
    p.play();
  }, [playing, stop]);

  return { playing, toggle };
}
