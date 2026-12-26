import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Choices, Field, OrSay, Problem, RoundButton, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Usual } from '@/lib/types';
import { capital } from '@/lib/words';

export default function AddNeed() {
  const router = useRouter();
  const usual = useData<Usual[]>('/needs/usual');
  const { people, me } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [item, setItem] = useState('');
  const [quantity, setQuantity] = useState('');
  const [who, setWho] = useState<string | null>(null);
  const speak = () => run('say', async () => {
    if (!rec.recording) { await rec.start(); return; }
    setItem((await wordsIn(await rec.stop())).text.replace(/[.।]+$/, ''));
  });
  const add = () => run('add', async () => { await api.post('/needs', { item: item.trim(), quantity: quantity.trim(), for_id: who ?? me?.id }); router.back(); });
  const picked = usual.data?.find((u) => u.item === item);
  return (
    <Screen bar={false} title="What do you need?" detail="Say it, type it or pick one" footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8 }}><Button title="Add to the list" busy={busy === 'add'} disabled={!item.trim()} onPress={add} /></View>}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <RoundButton icon={rec.recording ? 'stop' : 'mic'} label={rec.recording ? 'Stop' : 'Say what you need'} size={104} fill={color.coral} tone={color.white} busy={busy === 'say' && !rec.recording} onPress={speak} />
        {rec.recording ? <VoiceLine level={rec.level} /> : <OrSay>“Cooking oil, one litre”</OrSay>}
      </View>
      <Field label="Or type it" value={item} onChangeText={setItem} placeholder="Cooking oil" />
      <Field label="How much?" value={quantity} onChangeText={setQuantity} placeholder="1 litre" />
      {!!usual.data?.length && (
        <Choices label="Usually needed around now" options={usual.data.map((u) => [u.item, capital(u.item)] as const)} value={picked?.item ?? ''} onChange={(v) => { setItem(v); setQuantity(usual.data!.find((u) => u.item === v)?.quantity ?? ''); }} />
      )}
      <Choices label="Who is it for?" options={people.map((p) => [p.id, p.me ? 'Me' : p.name] as const)} value={who ?? me?.id ?? ''} onChange={setWho} />
      <Problem text={problem} />
      <T v="small" soft>Everyone in the family sees this list.</T>
    </Screen>
  );
}
