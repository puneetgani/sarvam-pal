import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { Button, Card, Choices, Done, Field, Holder, Note, Problem, Screen, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { CalendarEvent, Memory } from '@/lib/types';
import { clock, isoDay, longDay } from '@/lib/when';
import { both } from '@/lib/words';

/** Look a train up elsewhere, then keep the one you chose here. */
export default function Trains() {
  const { id, stay } = useLocalSearchParams<{ id: string; stay?: string }>();
  const router = useRouter();
  const event = useData<CalendarEvent>(`/events/${id}`);
  const memories = useData<Memory[]>('/memories');
  const { people, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [at, setAt] = useState<Date | null>(null);
  const [train, setTrain] = useState('');
  const [booked, setBooked] = useState<'no' | 'yes'>('no');
  const [tell, setTell] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const e = event.data;
  const day = isoDay(at ?? (e ? new Date(e.starts_at) : new Date()));
  const same = useData<{ events: CalendarEvent[] }>(stay ? `/events?start=${day}&end=${isoDay(new Date(new Date(`${day}T12:00:00`).getTime() + 86400000))}` : null);
  const plans = same.data?.events.filter((x) => x.id !== id && (!x.person_id || x.person_id === e?.person_id)) ?? [];
  const had = !!e && /\bbooked\b/i.test(e.note) && !/not booked/i.test(e.note);
  const likes = memories.data?.find((m) => m.mine && /\b(train|seat|berth|window)\b/i.test(m.text));
  const others = people.filter((p) => !p.me);
  const save = () => run('save', async () => {
    const when = at ?? new Date(e!.starts_at);
    const words = [train.trim() || 'Train', booked === 'yes' ? 'booked' : 'not booked yet'].join(', ');
    event.replace(await api.patch(`/events/${id}`, { starts_at: when.toISOString(), note: words }));
    if (tell.length) await api.post('/messages', { to: tell, text: `${e!.person_id === me?.id ? 'My train' : e!.title} leaves on ${longDay(when.toISOString())} at ${clock(when.toISOString())}.` });
    setSaved(true);
  });
  return (
    <Screen title={stay ? 'The train back' : 'Trains'} detail={e ? `${e.title}, ${longDay(e.starts_at)}` : undefined} right={<Holder art="train" fill={tint.blue} />} {...event} onRefresh={event.refresh}>
      {e && (
        <>
          <Card>
            <T v="lead">Find one on the railways’ own site, then keep it here.</T>
            <Button title="Open IRCTC" onPress={() => run('open', async () => { await Linking.openURL('https://www.irctc.co.in/nget/train-search').catch(() => { throw new Error('That didn’t open on this phone.'); }); })} />
            <T v="small" soft>Pal can’t see trains or prices, and can’t book. You choose and pay there.</T>
          </Card>
          {stay && had && <Note tint="yellow" icon="clock" title="You already have a ticket" detail="Cancel it on IRCTC yourself. The refund is shown there, and Pal can’t do it for you." />}
          {stay && plans.map((p) => <Note key={p.id} tint="lavender" icon="book" title={`${p.title}, ${clock(p.starts_at)}`} detail="On the calendar that day" />)}
          {likes && <Note tint="lavender" icon="book" title="Pal remembers" detail={likes.text} />}
          {saved ? (
            <><Done title="It’s on the calendar" detail={tell.length ? `Pal will tell ${both(tell.map((t) => people.find((p) => p.id === t)?.name ?? ''))}.` : undefined} /><Button title="Back to calendar" onPress={() => router.dismissTo('/calendar')} /></>
          ) : (
            <>
              <When label="When does it leave?" value={at ?? new Date(e.starts_at)} onChange={setAt} />
              <Field label="Which train?" value={train} onChangeText={setTrain} placeholder="Name or number" maxLength={60} />
              <Choices label="Is the ticket booked?" options={[['no', 'Not yet'], ['yes', 'Yes']]} value={booked} onChange={setBooked} />
              {others.length > 0 && <Choices label="Should Pal tell anyone?" options={others.map((p) => [p.id, p.name] as const)} value={tell} onChange={(v) => setTell(tell.includes(v) ? tell.filter((x) => x !== v) : [...tell, v])} />}
              <Problem text={problem} />
              <Button title="Keep this train" busy={busy === 'save'} onPress={save} />
            </>
          )}
        </>
      )}
    </Screen>
  );
}
