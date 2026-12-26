import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Choices, Field, Note, Problem, Screen } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { slots } from '@/lib/health';
import type { Medicine, Slot } from '@/lib/types';
import { isoDay } from '@/lib/when';

export default function AddMedicine() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const router = useRouter();
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [when, setWhen] = useState<Slot[]>([]);
  const [food, setFood] = useState<Medicine['food']>('');
  const [until, setUntil] = useState<Date | null>(null);
  const who = find(id);
  const save = () => run('save', async () => { await api.post(`/health/${id}/medicines`, { name: name.trim(), dose: dose.trim(), slots: when, food, until: until ? isoDay(until) : '' }); router.back(); });
  const month = () => { const d = new Date(); d.setDate(d.getDate() + 30); return d; };
  return (
    <Screen bar={false} title="Add a medicine" detail="Copy it from the packet, or scan the prescription"
      footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}><Problem text={problem} /><Button title="Save" busy={busy === 'save'} disabled={!name.trim() || !when.length} onPress={save} /></View>}>
      <Button icon="scan" look="line" title="Scan the prescription" onPress={() => router.replace({ pathname: '/health/scan', params: { person: id, kind: 'prescription' } })} />
      <Field label="Name on the packet" value={name} onChangeText={setName} placeholder="As printed" autoCorrect={false} />
      <Field label="How much?" value={dose} onChangeText={setDose} placeholder="As the doctor wrote" />
      <Choices label="When?" options={slots} value={when} onChange={(v) => setWhen(when.includes(v) ? when.filter((x) => x !== v) : [...when, v])} />
      <Choices label="With food?" options={[['before', 'Before'], ['after', 'After'], ['', 'Doesn’t matter']]} value={food} onChange={setFood} />
      <Choices label="When do the tablets run out?" options={[['', 'Not sure'], ['day', 'Pick a day']]} value={until ? 'day' : ''} onChange={(v) => setUntil(v ? month() : null)} />
      {until && <When dayOnly label="The last day" value={until} onChange={setUntil} />}
      <Note title={who?.me ? "Pal asks you about it" : `Pal asks ${who?.name ?? "them"} about it`} detail="Whenever they talk. It doesn’t ring at the exact time." />
    </Screen>
  );
}
