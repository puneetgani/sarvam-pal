import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Done, Heading, Holder, Note, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { GoalDetail, Note as CallNote } from '@/lib/types';
import { ago, isoDay, longDay } from '@/lib/when';
import { capital } from '@/lib/words';

/** How many days, up to today, have gone by without a tick. */
export const quietDays = (week: (boolean | null)[]) => { let n = 0; for (let i = week.length - 1; i >= 0 && !week[i]; i--) n++; return n; };

/** A goal has slipped. Nobody is told off. */
export default function GoalQuiet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const goal = useData<GoalDetail>(`/goals/${id}`);
  const notes = useData<CallNote[]>('/notes');
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const g = goal.data;
  const who = find(g?.person_id);
  const mine = who?.me;
  const name = mine ? 'you' : who?.name ?? 'them';
  const can = !!g && (mine || g.from_id === me?.id);
  const last = mine ? undefined : notes.data?.find((n) => n.person_id === g?.person_id);
  const monday = new Date();
  monday.setDate(monday.getDate() + ((8 - monday.getDay()) % 7 || 7));
  const resting = !!g?.paused_until && g.paused_until > isoDay(new Date());
  const quiet = g ? quietDays(g.week) : 0;
  const since = new Date();
  since.setDate(since.getDate() - quiet + 1);
  const pause = (until: string) => run('pause', async () => goal.replace(await api.post(`/goals/${id}/pause`, { until })));
  return (
    <Screen title="A few quiet days" detail={g ? `${capital(g.title)}, ${quiet >= 7 ? 'all this past week' : `since ${since.toLocaleDateString('en-IN', { weekday: 'long' })}`}` : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...goal} onRefresh={goal.refresh}>
      {g && (
        <>
          {last && <Card tint={who?.color}><T v="label" soft>From their last call, {ago(last.started_at).toLowerCase()}</T><T v="lead">{last.summary}</T></Card>}
          {resting && <><Done title={`Pal is resting this until ${longDay(g.paused_until)}`} detail="It won’t ask about it before then." />{can && <Button look="line" title="Start asking again" busy={busy === 'pause'} onPress={() => pause('')} />}</>}
          <Heading>What feels right?</Heading>
          <Rows items={[
            ...(can && !resting ? [{ key: 'rest', title: 'Rest until Monday', detail: 'Pal stops asking till then', left: <Holder icon="clock" fill={tint.yellow} />, onPress: () => pause(isoDay(monday)) }] : []),
            ...(can ? [{ key: 'less', title: 'Make it easier', detail: mine ? 'Shorter, or less often' : `${capital(name)} says yes to it first`, left: <Holder art="goals" fill={tint.green} />, onPress: () => router.push({ pathname: '/goal/new', params: { id } }) }] : []),
            ...(!mine && who ? [{ key: 'ask', title: `Ask how ${who.name} is`, detail: 'Better coming from you', left: <Holder icon="phone" fill={tint.blue} />, onPress: () => router.push({ pathname: '/family/[id]', params: { id: who.id } }) }] : []),
          ]} />
          <Problem text={problem} />
          <Note tint="lavender" icon="lock" title="Pal never scolds" detail={`It won’t mention missed days to ${name}.`} />
          <Button look="line" title="Leave it as it is" onPress={() => router.back()} />
        </>
      )}
    </Screen>
  );
}
