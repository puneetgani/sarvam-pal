import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Choices, Field, Note, OrSay, Problem, RoundButton, Screen } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';

export default function AddMemory() {
  const router = useRouter();
  const { people } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [text, setText] = useState('');
  const [about, setAbout] = useState<string | null>(null);
  const [who, setWho] = useState<string[]>([]);
  const others = people.filter((p) => !p.me);
  const speak = () => run('say', async () => { if (!rec.recording) { await rec.start(); return; } setText((await wordsIn(await rec.stop())).text); });
  const pick = (v: string) => setWho(v === 'me' ? [] : v === '*' ? ['*'] : who.includes(v) ? who.filter((x) => x !== v) : [...who.filter((x) => x !== '*'), v]);
  const save = () => run('save', async () => { await api.post('/memories', { text: text.trim(), about_id: about, who }); router.back(); });
  return (
    <Screen bar={false} title="Remember something" detail="Say it the way you’d tell a friend" footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}><Problem text={problem} /><Button title="Remember this" busy={busy === 'save'} disabled={!text.trim() || rec.recording} onPress={save} /></View>}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <RoundButton icon={rec.recording ? 'stop' : 'mic'} label={rec.recording ? 'Stop' : 'Say it'} size={104} fill={color.coral} tone={color.white} busy={busy === 'say' && !rec.recording} onPress={speak} />
        {rec.recording ? <VoiceLine level={rec.level} /> : <OrSay>In any language</OrSay>}
      </View>
      <Field label="Or type it" value={text} onChangeText={setText} placeholder="Papa doesn’t like raisins" multiline maxLength={500} />
      <Choices label="Who is it about?" options={people.map((p) => [p.id, p.me ? 'Me' : p.name] as const).sort((a, b) => Number(a[1] === 'Me') - Number(b[1] === 'Me'))} value={about ?? ''} onChange={(v) => setAbout(v === about ? null : v)} />
      <Choices label="Who may know?" options={[['me', 'Only me'], ...(others.length > 1 ? others.map((p) => [p.id, `Me and ${p.name}`] as const) : []), ['*', 'Everyone']]} value={who.length ? who : ['me']} onChange={pick} />
      <Note tint="lavender" icon="lock" title="Passwords and PINs don’t go here" detail="Pal won’t save them, even if you say them." />
    </Screen>
  );
}
