import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Button, Choices, Holder, Note, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { CalendarEvent, Order } from '@/lib/types';
import { clock, dayName, deliveryTimes, isoDay } from '@/lib/when';
import { count } from '@/lib/words';

/** When a basket should come: before it is sent (`new`), or after. */
export default function ChangeTime() {
  const p = useLocalSearchParams<{ id: string; day?: string; time?: string; for?: string; address?: string; door?: string; pay?: string; split?: string }>();
  const fresh = p.id === 'new';
  const router = useRouter();
  const order = useData<Order>(fresh ? null : `/orders/${p.id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [today] = useState(() => new Date());
  const days = [0, 1, 2, 3].map((n) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  const events = useData<{ events: CalendarEvent[] }>(`/events?start=${isoDay(days[0])}&end=${isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 4))}`);
  const [picked, setPicked] = useState<{ day?: string; time?: string }>({});
  const o = order.data;
  const day = picked.day ?? ((fresh ? p.day : o?.slot_day) || isoDay(days[1]));
  const time = picked.time ?? ((fresh ? p.time : o?.slot_time) || '17-18');
  const forId = fresh ? p.for : o?.for_id;
  const who = find(forId);
  const name = who && !who.me ? who.name : 'You';
  // Someone who is out within an hour of the delivery can't open the door.
  const [from, to] = time.split('-').map(Number);
  const busyWith = events.data?.events.find((e) => {
    const at = new Date(e.starts_at);
    const hour = at.getHours() + at.getMinutes() / 60;
    return isoDay(at) === day && (e.person_id === forId || (e.kind === 'visit' && find(e.person_id)?.place === who?.place)) && hour > from - 2 && hour < to + 1;
  });
  const free = (d: string, t: string) => d !== isoDay(today) || Number(t.split('-')[0]) > today.getHours();
  const times = deliveryTimes.filter(([t]) => free(day, t));
  const save = () => run('save', async () => {
    if (fresh) { router.dismissTo({ pathname: '/shop/address', params: { ...p, id: undefined, day, time } }); return; }
    await api.patch(`/orders/${p.id}`, { slot_day: day, slot_time: time });
    router.back();
  });
  return (
    <Screen title={fresh ? 'When should it come?' : 'Change the time'} detail={o ? `${who && !who.me ? `${who.name}’s` : 'Your'} basket, ${count(o.items.length, 'thing')}` : undefined} right={<Holder art="groceries" fill={tint.green} size={52} />} {...order} loading={!fresh && order.loading} onRefresh={fresh ? undefined : order.refresh}>
      <Choices label="Day" options={days.map((d) => [isoDay(d), dayName(d.toISOString(), true)] as const)} value={day} onChange={(d) => setPicked({ ...picked, day: d })} />
      {times.length ? <Choices label="Time" options={times} value={time as '09-11'} onChange={(t) => setPicked({ ...picked, time: t })} /> : <T soft>It’s too late for today. Pick another day.</T>}
      {busyWith && <Note tint="yellow" art="calendar" title="That time may not work" detail={`${busyWith.title} is at ${clock(busyWith.starts_at)}.`} />}
      {!fresh && name !== 'You' && <Note title={`Pal tells ${name} the new time`} detail="So they know to be at home." />}
      <Note tint="lavender" icon="chat" title={fresh ? 'The shop reads it in your message' : 'Tell the shop too'} detail={fresh ? 'They decide if they can make it.' : 'Pal can’t reach them. Send them a message yourself.'} />
      <Problem text={problem} />
      <Button title={fresh ? 'Use this time' : 'Change it'} busy={busy === 'save'} disabled={!free(day, time)} onPress={save} />
    </Screen>
  );
}
