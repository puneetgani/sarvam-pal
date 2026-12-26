import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Holder, Item, OrSay, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { CalendarEvent } from '@/lib/types';
import { clock, longDay } from '@/lib/when';
import { eventArt, travels } from '@/lib/words';

export default function ClashScreen() {
  const { a, b } = useLocalSearchParams<{ a: string; b: string }>();
  const router = useRouter();
  const one = useData<CalendarEvent>(`/events/${a}`);
  const two = useData<CalendarEvent>(`/events/${b}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const both = one.data && two.data ? [one.data, two.data].sort((x, y) => x.starts_at.localeCompare(y.starts_at)) : [];
  const gap = both.length ? Math.round((new Date(both[1].starts_at).getTime() - new Date(both[0].starts_at).getTime()) / 60000) : 0;
  const train = both.find((e) => travels(e.title));
  return (
    <Screen title="Two things at once" detail={both.length ? longDay(both[0].starts_at) : undefined} loading={one.loading || two.loading} error={one.error ?? two.error} refreshing={one.refreshing} onRefresh={() => { one.refresh(); two.refresh(); }}>
      {both.length > 0 && (
        <>
          {both.map((e) => {
            const who = find(e.person_id);
            return <Card key={e.id} tint={who?.color ?? 'yellow'} label={e.title} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id } })}><Item big onTint left={who ? <Face name={who.name} picture={who.picture} color={who.color} /> : <Holder art={eventArt(e.title)} />} title={e.title} detail={[clock(e.starts_at), e.place].filter(Boolean).join(', ')} /></Card>;
          })}
          <Card><T v="lead">{gap ? `Only ${gap} minutes apart.` : 'They start at the same time.'} Which one should move?</T></Card>
          {train && <Button title="Look at other trains" onPress={() => router.push({ pathname: '/trains/[id]', params: { id: train.id, ...(/\bback\b/i.test(train.title) && { stay: '1' }) } })} />}
          {both.filter((e) => e !== train).map((e) => <Button key={e.id} look="line" title={`Move ${e.title}`} onPress={() => router.push({ pathname: '/event/add', params: { id: e.id } })} />)}
          <Button look="line" title="Leave it as it is" busy={busy === 'ok'} onPress={() => run('ok', async () => { await api.post('/clashes/ok', { a, b }); router.back(); })} />
          <Problem text={problem} />
          <OrSay>Pal won’t change anything until you choose.</OrSay>
        </>
      )}
    </Screen>
  );
}
