import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Badge, Face, pictureFor } from '@/components/Picture';
import { Button, Card, Done, Empty, Heading, Item, OrSay, Pair, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint, type Tint } from '@/lib/theme';
import type { PastNeeds } from '@/lib/types';
import { clock, monthName, shortDay } from '@/lib/when';
import { capital } from '@/lib/words';

const tints: Tint[] = ['yellow', 'blue', 'green', 'lavender', 'pink'];

export default function PastNeedsScreen() {
  const router = useRouter();
  const past = useData<PastNeeds>('/needs/past');
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [settled, setSettled] = useState<string[]>([]);
  const [reminded, setReminded] = useState('');
  const months = new Map<string, PastNeeds['items']>();
  for (const n of past.data?.items ?? []) { const m = monthName(new Date(n.done_at)); months.set(m, [...(months.get(m) ?? []), n]); }
  // When it should run out again, at 9 in the morning.
  const due = (last: string, days: number) => { const d = new Date(last); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); return d; };
  const next = past.data?.repeats.filter((r) => r.every_days && due(r.last, r.every_days) > new Date() && !settled.includes(r.item)).sort((a, b) => due(a.last, a.every_days!).getTime() - due(b.last, b.every_days!).getTime())[0];
  const about = (d: number) => (d >= 26 && d <= 35 ? 'a month' : d >= 12 && d <= 16 ? 'two weeks' : d === 7 ? 'a week' : `${d} days`);
  const remind = () => run('remind', async () => {
    const at = due(next!.last, next!.every_days!);
    await api.post('/events', { title: `Buy ${[next!.item, next!.quantity].filter(Boolean).join(', ')}`, starts_at: at.toISOString(), person_id: me?.id ?? null, remind: 'morning' });
    setSettled([...settled, next!.item]);
    setReminded(`${shortDay(at.toISOString())} at ${clock(at.toISOString())}`);
  });
  return (
    <Screen title="Sorted already" detail="What the family got, and who got it" {...past} onRefresh={past.refresh}>
      {!months.size && <Empty title="Nothing yet" detail="Things move here once someone has got them." />}
      {[...months].map(([month, items]) => (
        <View key={month} style={{ gap: 14 }}>
          <Heading>{month}</Heading>
          <Rows items={items.map((n, i) => {
            const by = find(n.claimed_by);
            return { key: n.id, title: [capital(n.item), n.quantity].filter(Boolean).join(', '), detail: shortDay(n.done_at), left: <Badge name={pictureFor(n.item)} size={42} fill={tint[tints[i % tints.length]]} />,
              right: by && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Face name={by.name} picture={by.picture} color={by.color} size={30} /><T v="label" soft>{by.me ? 'You' : by.name}</T></View> };
          })} />
        </View>
      ))}
      <Problem text={problem} />
      {!!reminded && <Done title="It’s on the calendar" detail={reminded} />}
      {next && (
        <Card tint="yellow">
          <Item onTint left={<Badge name={pictureFor(next.item)} />} title={`${capital(next.item)} lasts about ${about(next.every_days!)}`} detail={`Shall Pal remind you on ${shortDay(due(next.last, next.every_days!).toISOString())}?`} />
          <Pair><Button small title="Make it monthly" onPress={() => router.push({ pathname: '/shop/monthly', params: { person: past.data!.items.find((n) => n.item === next.item)?.for_id ?? '' } })} /><Button small look="white" title="Remind me once" busy={busy === 'remind'} onPress={remind} /></Pair>
          <Pair><Button small look="white" title="No thanks" onPress={() => setSettled([...settled, next.item])} /></Pair>
        </Card>
      )}
      <OrSay>Once something has been bought twice, Pal can tell how long it lasts.</OrSay>
    </Screen>
  );
}
