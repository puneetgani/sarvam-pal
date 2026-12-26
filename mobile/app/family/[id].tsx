import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, Linking, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Empty, Holder, Pair, Problem, RoundButton, Rows, Screen, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import type { CalendarEvent, Clip, Goal, HealthOverview, Memory, Need, PersonDetail, Topic } from '@/lib/types';
import { ago, clock, clockOf, dayName, isoDay } from '@/lib/when';
import { both, capital, days } from '@/lib/words';

export const topicNames: Record<Topic, string> = { calls: 'calls', goals: 'goals', health: 'health', memories: 'what Pal remembers', urgent: 'if they’re hurt', number: 'phone number' };
export const callDays = (d: string) => (d === 'sunday' ? 'On Sundays' : d === 'some' ? 'Mondays, Wednesdays and Fridays' : 'Every day');

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { signOut } = useAuth();
  const person = useData<PersonDetail>(`/family/${id}`);
  const { find } = useFamily();
  const goals = useData<Goal[]>('/goals');
  const now = new Date();
  const events = useData<{ events: CalendarEvent[] }>(`/events?start=${isoDay(now)}&end=${isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14))}`);
  const needs = useData<Need[]>('/needs');
  const memories = useData<Memory[]>('/memories');
  const health = useData<HealthOverview>('/health');
  const clips = useData<Clip[]>(`/clips?kind=voice&person_id=${id}`);
  const { problem, run } = useAction();
  const p = person.data;
  const face = find(id);

  const rows: React.ComponentProps<typeof Rows>['items'] = [];
  if (p) {
    const next = <T extends string>(pathname: T) => () => router.push({ pathname, params: { id } } as never);
    const phoneOnly = !p.joined;
    if (p.has_phone || p.can_manage) rows.push({ key: 'calls', title: p.has_phone && p.call_time ? `Call time ${clockOf(p.call_time)}` : 'Pal’s phone calls', detail: p.consent === 'no' ? 'They said no to calls from Pal' : p.has_phone ? (p.call_time ? callDays(p.call_days) : 'No time set') : 'No phone number yet', left: <Holder icon="phone" fill={tint.green} />, onPress: p.can_manage ? next('/family/calls/[id]') : p.has_phone ? next('/calling/[id]') : undefined });
    const h = health.data?.find((x) => x.person_id === id);
    if (h) rows.push({ key: 'health', title: p.me ? 'Your health' : `${p.name}’s health`, detail: h.due ? `${h.taken} of ${h.due} medicines taken today` : 'Visits and reports', left: <Holder art="health" fill={tint.yellow} />, onPress: () => router.push({ pathname: '/health', params: { person: id } }) });
    for (const g of (goals.data ?? []).filter((x) => x.person_id === id).slice(0, 2)) rows.push({ key: g.id, title: capital(g.title), detail: g.status === 'waiting' ? 'Waiting for a yes' : !g.progress_shared ? 'Progress is private' : g.streak ? `${days(g.streak)} in a row` : `${days(g.total)} so far`, left: <Holder art="goals" fill={tint.pink} />, onPress: () => router.push({ pathname: '/goal/[id]', params: { id: g.id } }) });
    for (const e of (events.data?.events ?? []).filter((x) => x.person_id === id && new Date(x.starts_at) > now).slice(0, 2)) rows.push({ key: e.id, title: `${e.title}, ${dayName(e.starts_at)}`, detail: [clock(e.starts_at), e.place].filter(Boolean).join(', '), left: <Holder art={/train|travel/i.test(e.title) ? 'train' : /birthday/i.test(e.title) ? 'cake' : 'calendar'} fill={tint.blue} />, onPress: () => router.push({ pathname: '/event/[id]', params: { id: e.id } }) });
    for (const n of (needs.data ?? []).filter((x) => x.claimed_by === id && x.status === 'claimed').slice(0, 2)) rows.push({ key: n.id, title: `Getting ${[n.item, n.quantity].filter(Boolean).join(', ')}`, detail: 'From Shop', left: <Holder art="diya" fill={tint.yellow} />, onPress: () => router.push({ pathname: '/need/[id]', params: { id: n.id } }) });
    const known = (memories.data ?? []).filter((x) => x.owner_id === id);
    if (known.length) rows.push({ key: 'memory', title: 'What Pal remembers', detail: known[0].text, left: <Holder icon="book" fill={tint.yellow} />, onPress: () => router.push('/memory') });
    if (p.me) rows.push({ key: 'share', title: 'What Pal may share', detail: 'You choose who hears what', left: <Holder icon="lock" fill={tint.lavender} />, onPress: () => router.push('/sharing') });
    else if (!phoneOnly || p.shares_with_me.length) rows.push({ key: 'share', title: `What ${p.name} shares with you`, detail: p.shares_with_me.length ? capital(both(p.shares_with_me.map((t) => topicNames[t]))) : 'Nothing yet. They choose this themselves.', left: <Holder icon="lock" fill={tint.lavender} />, onPress: next('/family/shares/[id]') });
    if (clips.data?.length) rows.push({ key: 'voice', title: p.me ? 'What you recorded' : `${p.name}’s voice`, detail: clips.data[0].title, left: <Holder icon="play" fill={tint.peach} />, onPress: () => router.push({ pathname: '/voice/[id]', params: { id: clips.data![0].id } }) });
    if (p.me || p.shares_with_me.includes('urgent') || p.can_manage) rows.push({ key: 'trust', title: p.me ? 'If you need help' : `If ${p.name} needs help`, detail: 'Who hears, and in what order', left: <Holder icon="bell" fill={color.alarm} />, onPress: next('/family/trust/[id]') });
    if (p.can_manage && !p.joined) rows.push({ key: 'waiting', title: 'Their invitation', detail: p.consent === 'yes' ? 'They said yes to calls' : 'Not answered yet', left: <Holder icon="clock" fill={tint.blue} />, onPress: next(p.consent ? '/family/answer/[id]' : '/family/waiting/[id]') });
  }

  return (
    <Screen right={p?.can_manage && <RoundButton icon="gear" label={p.me ? 'Settings' : 'Change their details'} onPress={() => (p.me ? router.push('/settings') : router.push({ pathname: '/family/edit/[id]', params: { id } }))} />} {...person} onRefresh={person.refresh}>
      {p && (
        <>
          <Card tint={p.color} style={{ alignItems: 'center', paddingVertical: 20, gap: 6 }}>
            <Face name={p.name} picture={face?.picture ?? p.picture} color={p.color} size={112} ring={5} />
            <T v="big" accessibilityRole="header">{p.me ? `${p.name}, that’s you` : p.name}</T>
            <T v="small" tone={color.softOnTint} center>{[p.place, `Speaks ${languageName(p.language)}`].filter(Boolean).join('. ')}</T>
          </Card>
          {!p.me && (
            <Pair>
              {p.phone ? <Button small icon="phone" title={`Call ${p.name}`} onPress={() => run('dial', async () => { await Linking.openURL(`tel:${p.phone}`).catch(() => { throw new Error('This phone can’t make calls.'); }); })} />
                : p.has_phone ? <Button small icon="phone" title="Ask Pal to call" onPress={() => router.push({ pathname: '/calling/[id]', params: { id } })} />
                  : <Button small icon="chat" title="Open chat" onPress={() => router.push('/chat')} />}
              <Button small look="line" title="Send a message" onPress={() => router.push({ pathname: '/send', params: { to: id } })} />
            </Pair>
          )}
          <Problem text={problem} />
          {rows.length > 0 && <Rows items={rows} />}
          {p.calls.slice(0, 2).map((c) => (
            <Card key={c.id} label={c.summary} onPress={p.me ? undefined : () => router.push({ pathname: '/call/[id]', params: { id: c.id } })}><T v="label" soft>{ago(c.started_at)}</T><T v="said">{c.summary}</T></Card>
          ))}
          {!p.calls.length && !p.calls_shared && p.joined && <Empty title={`${p.name} keeps calls private`} detail={`${p.name} can share them under What Pal may share, or by telling Pal.`} />}
          {p.me && <Button look="line" tone={color.coralDeep} title="Sign out" onPress={() => Alert.alert('Sign out of Pal?', p.phone ? 'You can come back with your phone number or a new invite code.' : 'You need a new invite code to come back.', [{ text: 'Stay', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: signOut }])} />}
          <View />
        </>
      )}
    </Screen>
  );
}
