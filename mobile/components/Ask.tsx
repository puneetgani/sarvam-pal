import React from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Problem, RoundButton, s } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction } from '@/hooks/useData';
import { useLook } from '@/hooks/useLook';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { color, fontFor } from '@/lib/theme';

/** Type it, or tap the microphone and say it. */
export function Ask({ label, value, onChange, onDone, placeholder }: { label: string; value: string; onChange: (t: string) => void; onDone: (t: string) => void; placeholder: string }) {
  const rec = useRecorder();
  const { busy, problem, run } = useAction();
  const { size, strong } = useLook();
  const speak = () => run('say', async () => {
    if (!rec.recording) { await rec.start(); return; }
    const words = (await wordsIn(await rec.stop())).text.replace(/[.।?]+$/, '');
    onChange(words);
    if (words) onDone(words);
  });
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {rec.recording ? <View style={[s.input, { flex: 1, alignItems: 'center', justifyContent: 'center', height: 56, paddingVertical: 0 }]}><VoiceLine level={rec.level} /></View> : (
          <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={color.hint} returnKeyType="search" onSubmitEditing={() => value.trim() && onDone(value.trim())}
            style={StyleSheet.flatten([s.input, { flex: 1, fontFamily: fontFor(value, 'SemiBold'), fontSize: 18 * size }, strong && s.edge])} />
        )}
        <RoundButton icon={rec.recording ? 'stop' : 'mic'} label={rec.recording ? 'Stop' : 'Say it'} size={52} fill={color.coral} tone={color.white} busy={busy === 'say' && !rec.recording} onPress={speak} />
      </View>
      <Problem text={problem} />
    </>
  );
}
