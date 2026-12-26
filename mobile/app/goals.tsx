import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face, Picture } from '@/components/Picture';
import { Button, Card, Empty, Item, OrSay, Problem, s, Screen, T } from '@/components/ui';
import { Week } from '@/components/Week';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Goal } from '@/lib/types';
import { clockOf } from '@/lib/when';

export default function Goals() {
  const router = useRouter();
  const goals = useData<Goal[]>('/goals');
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const change = (g: Goal, body: object) => run(g.id, async () => goals.replace(await api.patch(`/goals/${g.id}`, body)));

  return (
    <Screen title="Goals for each other" detail="Small promises, kept together" right={<Picture name="goals" width={52} />} {...goals} onRefresh={goals.refresh}>
      <Problem text={problem} />
      {!goals.data?.length && <Empty title="No goals yet" detail="Set one for yourself or someone in the family. It starts when they say yes." />}
      {goals.data?.map((g) => {
        const who = find(g.person_id);
        const mine = g.person_id === me?.id;
        const theirs = who?.name ?? 'They';
        const from = g.from_id === me?.id ? 'you' : find(g.from_id)?.name;
        const days = g.week.filter(Boolean).length;
        const parts = [
          g.from_id === g.person_id ? '' : `From ${from}.`,
          g.status === 'waiting' ? `It starts when ${mine ? 'you say' : `${theirs} says`} yes.` : g.ask_time ? `Pal asks at ${clockOf(g.ask_time)}.` : '',
        ];
        return (
          <Card key={g.id} tint={who?.color}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${mine ? 'You' : theirs}: ${g.title}. Open`} onPress={() => router.push({ pathname: '/goal/[id]', params: { id: g.id } })}>
            <Item onTint left={who && <Face name={who.name} picture={who.picture} color={who.color} size={56} ring={3} />} title={`${mine ? 'You' : theirs}: ${g.title}`} detail={parts.filter(Boolean).join(' ')} right={<Icon name="next" size={20} />} />
            </Pressable>
            {g.status === 'active' && g.progress_shared && (
              <>
                <View style={{ flexDirection: 'row' }}><Week days={g.week} /></View>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <T v="label" style={{ flex: 1, fontFamily: 'Urbanist-SemiBold' }}>{days === 1 ? '1 day' : `${days} days`} this past week</T>
                  {mine
                    ? <Button small look="white" title={g.week[6] ? 'Undo today' : 'I did it today'} busy={busy === g.id} onPress={() => change(g, { done_today: !g.week[6] })} />
                    : days > 0 && <Button small look="white" title="Send a cheer" onPress={() => router.push({ pathname: '/goal/cheer/[id]', params: { id: g.id } })} />}
                </View>
              </>
            )}
            {g.status === 'active' && !!g.group_id && <Button small look="white" icon="family" title="See everyone" style={{ alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/goal/together/[id]', params: { id: g.id } })} />}
            {g.status === 'active' && !g.progress_shared && <T v="small" tone={color.softOnTint}>{theirs} keeps progress private.</T>}
            {g.status === 'waiting' && (mine ? (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button small style={{ flex: 1 }} title="Yes, start" busy={busy === g.id} onPress={() => change(g, { accept: true })} />
                <Button small style={{ flex: 1 }} look="white" title="No thanks" onPress={() => change(g, { accept: false })} />
              </View>
            ) : (
              <View style={[s.row, { gap: 8 }]}><Icon name="mic" size={20} /><T v="label" style={{ flex: 1, fontFamily: 'Urbanist-SemiBold' }}>Pal will ask {theirs} when they next talk</T></View>
            ))}
          </Card>
        );
      })}
      <Button icon="plus" title="Set a goal for someone" onPress={() => router.push('/goal/new')} />
      <OrSay>Or say “Pal, ask Papa about his walk.”</OrSay>
    </Screen>
  );
}
