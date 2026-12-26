import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, View } from 'react-native';

import { oftens } from '@/app/goal/new';
import { quietDays } from '@/app/goal/quiet/[id]';
import { Face, Picture } from '@/components/Picture';
import { Button, Card, Choices, Facts, Note, Pair, Problem, Screen, T, Toggles } from '@/components/ui';
import { Week } from '@/components/Week';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { GoalDetail } from '@/lib/types';
import { clockOf, isoDay, shortDay } from '@/lib/when';
import { both, capital, days } from '@/lib/words';

/** Half an hour before Pal asks. */
const early = (t: string) => { const m = (Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + 1410) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const howOften = (o: string) => oftens.find(([k]) => k === o)?.[1] ?? 'Every day';

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const goal = useData<GoalDetail>(`/goals/${id}`);
  const { find, me, people } = useFamily();
  const { busy, problem, run } = useAction();
  const g = goal.data;
  const who = find(g?.person_id);
  const from = find(g?.from_id);
  const mine = !!g && g.person_id === me?.id;
  const name = mine ? 'You' : who?.name ?? '';
  const change = (key: string, body: object) => run(key, async () => { await api.patch(`/goals/${id}`, body); if ('accept' in body && !body.accept) router.back(); else await goal.load(); });
  const keep = (key: string, body: object) => run(key, async () => { await api.put(`/goals/${id}`, body); await goal.load(); });
  const resting = !!g?.paused_until && g.paused_until > isoDay(new Date());
  const stop = () => Alert.alert('Stop this goal?', 'Its days are deleted too.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Stop', style: 'destructive', onPress: () => run('stop', async () => { await api.delete(`/goals/${id}`); router.back(); }) }]);
  const fromWords = g && (g.from_id === g.person_id ? '' : from?.me ? 'from you' : `from ${from?.name ?? 'someone'}`);

  if (g?.status === 'waiting' && mine) {
    const less = g.often === 'daily' ? '3 a week' : g.often === '3 a week' ? '2 a week' : g.often === '2 a week' ? 'weekly' : null;
    return (
      <Screen title="A goal for you" detail={capital(fromWords ?? '')} right={from && <Face name={from.name} picture={from.picture} color={from.color} />} {...goal} onRefresh={goal.refresh}>
        <Card tint={from?.color ?? 'lavender'}><T v="big">{capital(g.title)}</T>{!!g.note && <T v="said">“{g.note}”</T>}</Card>
        <Facts rows={[['How often', howOften(g.often)], ['Pal asks', g.ask_time ? `Around ${clockOf(g.ask_time)}, when you talk` : 'When you talk'], ['Who sees it', both(g.seen_by.map((p) => (p === me?.id ? 'You' : find(p)?.name ?? '')).filter(Boolean).sort((a) => (a === 'You' ? -1 : 1))) || 'You']]} />
        <Problem text={problem} />
        <Button title="Yes, I’ll try" busy={busy === 'yes'} onPress={() => change('yes', { accept: true })} />
        {less && <Button look="line" title={`Yes, but ${howOften(less).toLowerCase()}`} busy={busy === 'less'} onPress={() => change('less', { accept: true, often: less })} />}
        <Button look="line" title="Not for me" busy={busy === 'no'} onPress={() => change('no', { accept: false })} />
        <T v="small" soft center>{from?.name} sees that it exists. They see your days only if you share your goals.</T>
      </Screen>
    );
  }
  if (g && g.progress_shared && g.total > 0 && g.total % 30 === 0 && g.week[6]) {
    const cheering = g.cheering.map((p) => find(p)).filter((p) => !!p);
    return (
      <Screen tone={color.blush} {...goal} onRefresh={goal.refresh}>
        <View style={{ alignItems: 'center', gap: 10 }}>
          {who?.picture === 'mummie' || /^(mummie|mummy|mum|mom|amma|maa?|aai)$/i.test(who?.name ?? '') ? <Picture name="celebrate" width={330} height={226} /> : who && <Face name={who.name} picture={who.picture} color={who.color} size={170} ring={6} />}
          <T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 39 }}>{name} did it {g.total} days!</T>
          <T soft center style={{ fontSize: 18 }}>{capital(g.title)}. Started {shortDay(g.created_at)}{fromWords ? `, ${fromWords}` : ''}.</T>
          {cheering.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{cheering.map((p) => <Face key={p!.id} name={p!.name} picture={p!.picture} color={p!.color} size={42} ring={2.5} />)}<T v="strong">{cheering.length > 1 ? 'are' : 'is'} cheering</T></View>}
        </View>
        {!mine && <Button title={`Cheer ${name} on`} onPress={() => router.push({ pathname: '/goal/cheer/[id]', params: { id } })} />}
        <Button look="white" title="Keep it going" onPress={() => router.back()} />
        <Button look="white" style={{ backgroundColor: 'transparent' }} tone={color.coralDeep} title="Stop this goal" onPress={stop} />
        <Problem text={problem} />
      </Screen>
    );
  }
  return (
    <Screen title={g ? capital(g.title) : ''} detail={g ? [name, howOften(g.often).toLowerCase(), fromWords].filter(Boolean).join(', ') : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...goal} onRefresh={goal.refresh}>
      {g && (
        <>
          {g.status === 'waiting' && <Card tint={who?.color}><T v="lead">It starts when {name} says yes.</T><T>Pal asks the next time they talk.</T></Card>}
          {g.status === 'active' && g.progress_shared && (
            <>
              <Card tint={who?.color}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <T style={{ fontSize: 58, lineHeight: 64, fontFamily: 'Urbanist-ExtraBold' }}>{g.often === 'daily' ? g.streak : g.week.filter(Boolean).length}</T>
                  <T v="lead" style={{ flex: 1 }}>{g.often === 'daily' ? `${g.streak === 1 ? 'day' : 'days'} in a row${g.streak > 1 && g.streak === g.best ? `, ${mine ? 'your' : 'their'} best yet` : ''}` : `${g.week.filter(Boolean).length === 1 ? 'time' : 'times'} this past week`}</T>
                </View>
              </Card>
              <Card>
                {g.weeks.map((w) => <View key={w.to} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><T v="tiny" soft style={{ width: 68 }}>To {new Date(w.to).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</T><Week days={w.days} off={color.rule} height={28} /></View>)}
                <T v="small" soft>{days(g.total)} altogether. {g.best > 1 ? `The longest run was ${days(g.best)}.` : ''}</T>
              </Card>
            </>
          )}
          {g.status === 'active' && !g.progress_shared && <Card><T v="lead">{name} keeps progress private.</T><T soft>They can share it under What Pal may share.</T></Card>}
          {!!g.note && <Card><T v="label" soft>Why, from {from?.me ? 'you' : from?.name}</T><T v="lead">“{g.note}”</T></Card>}
          {g.status === 'active' && g.progress_shared && g.total > 0 && (resting || quietDays(g.week) >= 2) && <Note tint="yellow" icon="clock" title={resting ? `Resting until ${shortDay(g.paused_until)}` : 'A few quiet days'} detail={resting ? 'Pal isn’t asking about it' : 'See what feels right'} onPress={() => router.push({ pathname: '/goal/quiet/[id]', params: { id } })} />}
          {g.status === 'active' && mine && (
            <>
              <Toggles items={[
                { key: 'nudge', title: g.nudge ? `Nudge me at ${clockOf(g.nudge)}` : 'Nudge me', detail: 'In What’s new, not a call', on: !!g.nudge, disabled: busy === 'nudge', onChange: (on) => keep('nudge', { nudge: on ? early(g.ask_time || '18:30') : '' }) },
                ...(from && !from.me ? [{ key: 'tell', title: `Tell ${from.name} how I’m doing`, detail: 'Only this goal', on: g.tell, disabled: busy === 'tell', onChange: (tell: boolean) => keep('tell', { tell }) }] : []),
              ]} />
              {!!g.nudge && <Choices label="Nudge me at" options={[...new Set([g.nudge, '07:00', '12:30', '18:00', '20:00', '22:30'])].sort().map((x) => [x, clockOf(x)] as const)} value={g.nudge} onChange={(nudge) => keep('nudge', { nudge })} />}
            </>
          )}
          <Problem text={problem} />
          {(mine || from?.me) && (
            <Pair>
              {mine ? <Button title={g.week[6] ? 'Undo today' : 'I did it today'} busy={busy === 'today'} onPress={() => change('today', { done_today: !g.week[6] })} />
                : <Button title="Send a cheer" onPress={() => router.push({ pathname: '/goal/cheer/[id]', params: { id } })} />}
              <Button look="line" title="Change goal" onPress={() => router.push({ pathname: '/goal/new', params: { id } })} />
            </Pair>
          )}
          {g.status === 'active' && people.length > 1 && <Button look="line" icon="family" title={g.group_id ? 'See everyone' : 'Do it together'} onPress={() => router.push({ pathname: '/goal/together/[id]', params: { id } })} />}
          {!mine && !from?.me && <Button title="Send a cheer" onPress={() => router.push({ pathname: '/goal/cheer/[id]', params: { id } })} />}
          {(mine || from?.me) && <Button look="white" style={{ backgroundColor: 'transparent' }} tone={color.coralDeep} title="Stop this goal" busy={busy === 'stop'} onPress={stop} />}
        </>
      )}
    </Screen>
  );
}
