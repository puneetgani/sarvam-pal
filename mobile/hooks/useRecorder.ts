import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api, fileForm } from '@/lib/api';

/** Record someone speaking. `stop` gives back the file on this phone. */
export function useRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const [recording, setRecording] = useState(false);
  const [heard, setHeard] = useState({ level: 0, seconds: 0 });
  const live = useRef(false);

  const start = useCallback(async () => {
    if (!(await AudioModule.requestRecordingPermissionsAsync()).granted) throw new Error('Pal needs the microphone. Turn it on for Pal in your phone settings.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    // A stuck microphone must not leave the page waiting for ever.
    let late: ReturnType<typeof setTimeout> | undefined;
    const stuck = new Promise<never>((_, fail) => { late = setTimeout(() => fail(new Error('The microphone didn’t start. Close Pal, open it and try again.')), 8000); });
    await Promise.race([recorder.prepareToRecordAsync(), stuck]).finally(() => clearTimeout(late));
    recorder.record();
    live.current = true;
    setRecording(true);
  }, [recorder]);
  const stop = useCallback(async () => {
    live.current = false;
    setRecording(false);
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!recorder.uri) throw new Error('Nothing was recorded. Try again.');
    return recorder.uri;
  }, [recorder]);
  // Leaving the page must not leave the microphone on.
  useEffect(() => () => { if (live.current) { live.current = false; setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {}); } }, []);

  // Asked only while recording: asking a recorder that is still getting ready holds up the whole app.
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => {
      const now = recorder.getStatus();
      // Loudness comes in decibels below full. Quiet rooms sit near -50.
      setHeard({ level: Math.max(0, Math.min(1, ((now.metering ?? -60) + 50) / 50)), seconds: Math.floor(now.durationMillis / 1000) });
    }, 120);
    return () => { clearInterval(timer); setHeard({ level: 0, seconds: 0 }); };
  }, [recording, recorder]);
  return { recording, ...heard, start, stop };
}

/** The words in a recording. It isn't kept or sent to anyone. */
export const wordsIn = (uri: string) => api.post<{ text: string; language: string }>('/transcribe', fileForm(uri, 'note.m4a', 'audio/mp4'));
