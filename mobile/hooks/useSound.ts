import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { API, authHeaders } from '@/lib/api';

/** One recording that can be stopped, started again and slowed down. */
export function useSound(path: string) {
  const player = useRef<AudioPlayer | null>(null);
  const [now, setNow] = useState({ playing: false, at: 0, length: 0 });
  const [slow, setSlow] = useState(false);
  useEffect(() => () => { player.current?.remove(); player.current = null; }, [path]);

  const play = useCallback(async (from?: number) => {
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    if (!player.current) {
      const p = createAudioPlayer({ uri: API + path, headers: authHeaders() }, { updateInterval: 200 });
      p.addListener('playbackStatusUpdate', (st) => setNow({ playing: st.playing && !st.didJustFinish, at: st.didJustFinish ? st.duration : st.currentTime, length: st.duration || 0 }));
      player.current = p;
    }
    const p = player.current;
    if (from !== undefined || (p.duration > 0 && p.currentTime >= p.duration - 0.05)) await p.seekTo(from ?? 0);
    p.play();
  }, [path]);
  const stop = useCallback(() => player.current?.pause(), []);
  const slower = useCallback(() => { setSlow(!slow); player.current?.setPlaybackRate(slow ? 1 : 0.75, 'high'); }, [slow]);
  return { ...now, slow, play, stop, slower };
}
