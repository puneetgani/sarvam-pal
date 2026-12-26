import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Choices, Field, Note, Problem, Screen } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { CalendarEvent } from '@/lib/types';
import { both } from '@/lib/words';

export const reminds = [['', 'No reminder'], ['day', 'The day before'], ['morning', 'That morning'], ['both', 'Both']] as const;
type Form = { title: string; at: Date; person_id: string; place: string; note: string; kind: string; remind: string };

const nextHour = () => { const d = new Date(); d.setHours(d.getHours() + 1, 0, 0, 0); return d; };

/** Add an event, or change one that exists. */
export default function AddEvent() {
  const { id, kind, person } = useLocalSearchParams<{ id?: string; kind?: string; person?: string }>();
  const router = useRouter();
  const old = useData<CalendarEvent>(id ? `/events/${id}` : null);
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [start] = useState(nextHour);
  const [change, setChange] = useState<Partial<Form>>({});
  const o = old.data;
  const f: Form = { title: o?.title ?? '', at: o ? new Date(o.starts_at) : start, person_id: o?.person_id ?? person ?? '', place: o?.place ?? '', note: o?.note ?? '', kind: o?.kind ?? kind ?? 'event', remind: o?.remind ?? 'morning', ...change };
  const put = (c: Partial<Form>) => setChange({ ...change, ...c });
  const who = find(f.person_id);
  const told = people.filter((p) => !p.me && !p.joined && p.has_phone && (!f.person_id || p.id === f.person_id)).map((p) => p.name);
  const save = () => run('save', async () => {
    const body = { title: f.title.trim(), starts_at: f.at.toISOString(), place: f.place.trim(), note: f.note.trim(), kind: f.kind, remind: f.remind };
    if (id) await api.patch(`/events/${id}`, { ...body, person_id: f.person_id });
    else await api.post('/events', { ...body, person_id: f.person_id || null });
    router.back();
  });
  return (
    <Screen bar={false} title={id ? 'Change the event' : 'Add an event'} detail="Or just tell Pal about it" loading={!!id && old.loading} error={old.error}
      footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}><Problem text={problem} /><Button title={id ? 'Save' : 'Add it'} busy={busy === 'save'} disabled={!f.title.trim()} onPress={save} /></View>}>
      <Field label="What is it?" value={f.title} onChangeText={(title) => put({ title })} placeholder="Lunch with Chachu" />
      <When label="Day and time" value={f.at} onChange={(at) => put({ at })} />
      {!id && people.length > 1 && <Button small look="line" icon="clock" title="When is everyone free?" style={{ alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/free', params: { title: f.title } })} />}
      <Choices label="Who’s going?" options={[['', 'Everyone'], ...people.map((p) => [p.id, p.me ? 'Just me' : p.name] as const)]} value={f.person_id} onChange={(person_id) => put({ person_id })} />
      <Field label="Where?" value={f.place} onChangeText={(place) => put({ place })} />
      <Choices label="What kind?" options={[['event', 'A plan'], ['visit', 'Doctor or test']]} value={f.kind} onChange={(k) => put({ kind: k })} />
      <Choices label={who && !who.me ? `Pal reminds ${who.name}` : 'Pal reminds'} options={reminds} value={f.remind as ''} onChange={(remind) => put({ remind })} />
      {told.length > 0 && !!f.remind && <Note title={`Pal tells ${both(told)}`} detail="When they next talk on that day. It doesn’t ring only for this." />}
    </Screen>
  );
}
