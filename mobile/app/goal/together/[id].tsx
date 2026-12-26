import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { howOften } from '@/app/goal/[id]';
import { Face, Picture } from '@/components/Picture';
import { Bar, Button, Card, Empty, Pair, Problem, s, Screen, T } from '@/components/ui';
import { Week } from '@/components/Week';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { TogetherGoal } from '@/lib/types';
import { capital } from '@/lib/words';

export default function Together() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const goal = useData<TogetherGoal>(`/goals/${id}/together`);
  const { people, find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const g = goal.data;
  const mine = g?.people.find((p) => p.person_id === me?.id);
  const today = !!mine?.week[6];
  const others = g?.people.filter((p) => p.person_id !== me?.id && p.status === 'active') ?? [];
  const hidden = others.some((p) => !p.progress_shared);
  const mark = () => run('today', async () => { await api.patch(`/goals/${mine!.id}`, mine!.status === 'waiting' ? { accept: true } : { done_today: !today }); await goal.load(); });
  return (
    <Screen title={g ? capital(g.title) : ''} detail={g ? `${g.group ? 'Together' : 'On their own for now'}, ${howOften(g.often).toLowerCase()}` : undefined} right={<Picture name="goals" width={52} />} {...goal} onRefresh={goal.refresh}>
      {g && !g.group && (
        <>
          <Empty title="Do this one together?" detail="Everyone gets asked. Each person says yes for themselves, and phone-only people are asked on their next call." />
          <Problem text={problem} />
          <Button title={people.length > 2 ? 'Ask everyone' : 'Do it together'} busy={busy === 'start'} disabled={people.length < 2} onPress={() => run('start', async () => goal.replace(await api.post(`/goals/${id}/together`)))} />
          <Button look="line" title="Not now" onPress={() => router.back()} />
        </>
      )}
      {g?.group && (
        <>
          <Card tint="yellow">
            <T style={{ fontSize: 44, lineHeight: 52, fontFamily: 'Urbanist-ExtraBold' }}>{g.done} of {g.of}</T>
            <T v="strong">days kept this past week</T>
            <Bar part={g.of ? g.done / g.of : 0} back={color.white} />
          </Card>
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {g.people.map((p, i) => {
              const who = find(p.person_id);
              return who && (
                <View key={p.id} style={[s.listRow, { flexDirection: 'row', alignItems: 'center', gap: 10 }, i < g.people.length - 1 && s.ruled]}>
                  <Face name={who.name} picture={who.picture} color={who.color} size={42} />
                  <T v="strong" numberOfLines={1} style={{ width: 74 }}>{who.me ? 'You' : who.name}</T>
                  {p.status === 'waiting' ? <T v="small" soft style={{ flex: 1 }}>{who.me ? 'Waiting for your yes' : 'Hasn’t said yes yet'}</T> : !p.progress_shared ? <T v="small" soft style={{ flex: 1 }}>Keeps progress private</T> : <Week days={p.week} off={color.rule} height={24} />}
                </View>
              );
            })}
          </Card>
          {hidden && <T v="small" soft center>The total leaves out days you can’t see.</T>}
          <Problem text={problem} />
          <Pair>
            {mine ? <Button icon={mine.status === 'active' && !today ? 'check' : undefined} title={mine.status === 'waiting' ? 'Yes, I’m in' : today ? 'Undo today' : 'I did it today'} busy={busy === 'today'} onPress={mark} /> : null}
            {others.length ? <Button look="line" title="Send a cheer" onPress={() => router.push({ pathname: '/goal/cheer/[id]', params: { id: [...others].sort((a, b) => b.week.filter(Boolean).length - a.week.filter(Boolean).length)[0].id } })} /> : null}
          </Pair>
        </>
      )}
    </Screen>
  );
}
