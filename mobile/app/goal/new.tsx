import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Choices, Field, Note, Problem, Screen } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Goal } from '@/lib/types';

export const oftens = [['daily', 'Every day'], ['3 a week', '3 times a week'], ['2 a week', 'Twice a week'], ['weekly', 'Once a week']] as const;
export const askTimes = [['', 'Any time'], ['08:00', 'Morning'], ['13:00', 'Afternoon'], ['18:00', 'Evening'], ['22:00', 'Night']] as const;
const ideas = ['Walk 20 minutes', 'Drink more water', 'Call an old friend', 'Learn UPI', 'Sleep early'];

/** Set a goal, or change one that exists. */
export default function NewGoal() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const goals = useData<Goal[]>(id ? '/goals' : null);
  const old = goals.data?.find((g) => g.id === id);
  const { people, me, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<Partial<{ person_id: string; title: string; often: string; ask_time: string; note: string }>>({});
  const f = { person_id: old?.person_id ?? people.find((p) => !p.me)?.id ?? me?.id ?? '', title: old?.title ?? '', often: old?.often ?? 'daily', ask_time: old?.ask_time ?? '', note: old?.note ?? '', ...form };
  const who = find(f.person_id);
  const mine = !who || who.me;
  const put = (change: typeof form) => setForm({ ...form, ...change });
  const save = () => run('save', async () => {
    if (id) await api.put(`/goals/${id}`, { title: f.title.trim(), often: f.often, ask_time: f.ask_time, note: f.note.trim() });
    else await api.post('/goals', { ...f, title: f.title.trim(), note: f.note.trim() });
    router.back();
  });
  return (
    <Screen bar={false} title={id ? 'Change the goal' : 'Set a goal'} detail="They decide whether to take it on" footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}><Problem text={problem} /><Button title={id ? 'Save' : mine ? 'Start this goal' : `Ask ${who.name}`} busy={busy === 'save'} disabled={!f.title.trim()} onPress={save} /></View>}>
      {!id && <Choices label="Who is it for?" options={[...people].sort((a, b) => Number(a.me) - Number(b.me)).map((p) => [p.id, p.me ? 'Me' : p.name] as const)} value={f.person_id} onChange={(person_id) => put({ person_id })} />}
      <Field label="What’s the goal?" value={f.title} onChangeText={(title) => put({ title })} placeholder="Walk every evening" maxLength={120} />
      {!id && <Choices label="Ideas" options={ideas.map((i) => [i, i] as const)} value={f.title} onChange={(title) => put({ title })} />}
      <Choices label="How often?" options={oftens} value={f.often as 'daily'} onChange={(often) => put({ often })} />
      <Choices label="When should Pal ask?" options={askTimes} value={f.ask_time as ''} onChange={(ask_time) => put({ ask_time })} />
      {!mine && <Field label="Say why, if you like" value={f.note} onChangeText={(note) => put({ note })} multiline maxLength={200} placeholder="It would make me happy" />}
      {!mine && <Note title={`Pal asks ${who.name} first`} detail={id ? 'If you change what the goal is or how often, it needs a new yes.' : 'It starts only if they say yes.'} />}
    </Screen>
  );
}
