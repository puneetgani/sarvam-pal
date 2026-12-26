import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Badge, pictureFor } from '@/components/Picture';
import { Button, Card, Choices, Done, Empty, Field, Holder, Item, Note, Problem, RoundButton, Screen, Sheet, Steps, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint, type Tint } from '@/lib/theme';
import type { Trip } from '@/lib/types';
import { clock, isoDay } from '@/lib/when';
import { both, capital, travels } from '@/lib/words';

const tints: Tint[] = ['yellow', 'lavender', 'green', 'pink'];
const noon = (day: string) => new Date(`${day}T12:00:00`);
const short = (d: Date) => d.toLocaleDateString('en-IN', { weekday: 'short' });
const long = (day: string, month = true) => noon(day).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', ...(month && { month: 'long' }) });

/** Going home: the days, the trains, and what to bring. */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const trips = useData<Trip[]>('/trips');
  const { people, find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<{ id?: string; place: string; goes: Date; comes: Date } | null>(null);
  const [thing, setThing] = useState('');
  const t = trips.data?.find((x) => x.id === id) ?? trips.data?.[0];
  const who = find(t?.person_id);
  const mine = who?.me;
  const there = people.filter((p) => !p.me && !!t && p.place.trim().toLowerCase() === t.place.trim().toLowerCase());
  const places = [...new Set(people.filter((p) => !p.me && p.place && p.place !== me?.place).map((p) => p.place))];
  const put = (key: string, body: object) => run(key, async () => trips.replace(await api.patch(`/trips/${t!.id}`, body)));
  const start = () => { const goes = new Date(); goes.setDate(goes.getDate() + 7); const comes = new Date(goes); comes.setDate(comes.getDate() + 3); setForm({ place: places[0] ?? '', goes, comes }); };
  const save = () => run('save', async () => {
    const body = { place: form!.place.trim(), goes: isoDay(form!.goes), comes: isoDay(form!.comes) };
    trips.replace(form!.id ? await api.patch<Trip[]>(`/trips/${form!.id}`, body) : await api.post<Trip[]>('/trips', body));
    setForm(null);
  });
  // The train has to be on the calendar before one can be kept there.
  const train = (day: string, stay: boolean) => run(stay ? 'back' : 'go', async () => {
    const old = t!.events.find((e) => travels(e.title) && isoDay(new Date(e.starts_at)) === day);
    let ref = old?.id;
    if (!ref) {
      const at = new Date(`${day}T09:00:00`);
      const title = stay ? `Train back to ${me?.place || 'home'}` : `Train to ${t!.place}`;
      ref = (await api.post<{ id: string }>('/events', { title, starts_at: at.toISOString(), person_id: me!.id, place: '', kind: 'event', remind: 'day', note: 'Not booked yet' })).id;
    }
    router.push({ pathname: '/trains/[id]', params: { id: ref, ...(stay && { stay: '1' }) } });
  });
  const trainOn = (day: string) => t?.events.find((e) => travels(e.title) && isoDay(new Date(e.starts_at)) === day);
  const booked = (e?: { note: string }) => !!e && /\bbooked\b/i.test(e.note) && !/not booked/i.test(e.note);
  const go = t && trainOn(t.goes);
  const back = t && trainOn(t.comes);
  return (
    <Screen title={!t || mine ? 'Your trip home' : `${who?.name}’s trip home`} detail={t ? `${long(t.goes, t.goes.slice(0, 7) !== t.comes.slice(0, 7))} to ${long(t.comes)}` : 'The days, the trains and what to bring'} right={t && mine ? <RoundButton icon="gear" label="Change the days" onPress={() => setForm({ id: t.id, place: t.place, goes: noon(t.goes), comes: noon(t.comes) })} /> : <Holder art="house" fill={tint.blue} size={52} />} {...trips} onRefresh={trips.refresh}>
      {trips.data && !t && <><Empty title="No trip planned" detail="Say when you’re going, and Pal keeps the rest together." /><Button title="Plan a trip" onPress={start} /></>}
      {trips.data && trips.data.length > 1 && t && <Choices options={trips.data.map((x) => [x.id, find(x.person_id)?.me ? `You, ${x.place}` : `${find(x.person_id)?.name}, ${x.place}`] as const)} value={t.id} onChange={(v) => router.setParams({ id: v })} />}
      {t && (
        <>
          <Steps steps={[
            { title: `${short(noon(t.goes))}, ${go ? go.title.charAt(0).toLowerCase() + go.title.slice(1) : `go to ${t.place}`}`, detail: go ? [clock(go.starts_at), go.note].filter(Boolean).join(', ') : 'No train chosen yet', done: booked(go) },
            ...t.events.filter((e) => e !== go && e !== back).slice(0, 8).map((e) => ({ title: `${short(new Date(e.starts_at))}, ${e.title}`, detail: [clock(e.starts_at), e.place, e.person_id ? '' : 'everyone'].filter(Boolean).join(', '), done: true })),
            { title: `${short(noon(t.comes))}, ${back ? back.title.charAt(0).toLowerCase() + back.title.slice(1) : `back to ${who?.place || 'the city'}`}`, detail: back ? [clock(back.starts_at), back.note].filter(Boolean).join(', ') : 'No train chosen yet', done: booked(back) },
          ]} />
          <Problem text={form ? null : problem} />
          {mine && !booked(go) && <Button icon="next" title={`Choose ${noon(t.goes).toLocaleDateString('en-IN', { weekday: 'long' })}’s train`} busy={busy === 'go'} onPress={() => train(t.goes, false)} />}
          {mine && !booked(back) && <Button look="line" title="Choose the train back" busy={busy === 'back'} onPress={() => train(t.comes, true)} />}
          <Card>
            <T v="strong" style={{ fontSize: 18 }}>To take {mine ? 'with you' : 'along'}</T>
            {!t.take.length && <T soft>Nothing on the list yet.</T>}
            {t.take.map((x, i) => <Item key={x} left={<Badge name={pictureFor(x)} size={42} fill={tint[tints[i % 4]]} />} title={capital(x)} right={<RoundButton icon="close" size={34} label={`Take ${x} off the list`} onPress={() => put('take', { take: t.take.filter((y) => y !== x) })} />} />)}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}><View style={{ flex: 1 }}><Field label="Add something" value={thing} onChangeText={setThing} placeholder="Besan laddu, no raisins" maxLength={120} /></View><Button look="line" title="Add" busy={busy === 'take'} disabled={!thing.trim() || t.take.includes(thing.trim())} onPress={async () => { await put('take', { take: [...t.take, thing.trim()] }); setThing(''); }} /></View>
          </Card>
          {mine && there.length > 0 && (t.told ? <Done title={`Pal tells ${both(there.map((p) => p.name))} your plan`} detail="On their next call, or in the app. If the days change, tell them again." />
            : <Note tint="green" icon="phone" title={`Tell ${both(there.map((p) => p.name))} your plan?`} detail="Pal says it on their next call" onPress={() => run('tell', async () => trips.replace(await api.post(`/trips/${t.id}/tell`)))} />)}
          {mine && <Button look="white" style={{ backgroundColor: 'transparent' }} title="Remove this trip" busy={busy === 'remove'} onPress={() => run('remove', async () => trips.replace(await api.delete(`/trips/${t.id}`)))} />}
          {!mine && <Button look="line" title="Plan a trip of your own" onPress={start} />}
        </>
      )}
      <Sheet title={form?.id ? 'Change the trip' : 'Plan a trip'} open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            {places.length > 0 && <Choices label="Where to?" options={places.map((p) => [p, p] as const)} value={form.place} onChange={(place) => setForm({ ...form, place })} />}
            <Field label={places.length ? 'Or somewhere else' : 'Where to?'} value={form.place} onChangeText={(place) => setForm({ ...form, place })} maxLength={120} />
            <When dayOnly label="You go on" value={form.goes} from={new Date()} onChange={(goes) => setForm({ ...form, goes, comes: form.comes < goes ? goes : form.comes })} />
            <When dayOnly label="You come back on" value={form.comes} from={form.goes} onChange={(comes) => setForm({ ...form, comes })} />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} disabled={!form.place.trim()} onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
