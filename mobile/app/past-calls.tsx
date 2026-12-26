import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face } from '@/components/Picture';
import { Choices, Empty, Heading, Note, Rows, Screen } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import type { PastCall } from '@/lib/types';
import { daysAway, shortDay } from '@/lib/when';

export const unanswered: Record<string, string> = { no_answer: 'Didn’t pick up', busy: 'The line was busy', failed: 'The call didn’t go through', ringing: 'Ringing, or waiting for the call to end' };

export default function PastCalls() {
  const router = useRouter();
  const calls = useData<PastCall[]>('/past-calls');
  const { people, find } = useFamily();
  const [who, setWho] = useState('');
  const all = calls.data ?? [];
  const shown = all.filter((c) => !who || c.person_id === who);
  const callers = people.filter((p) => all.some((c) => c.person_id === p.id));
  const groups: [string, PastCall[]][] = [
    ['This week', shown.filter((c) => daysAway(c.started_at) > -7)],
    ['Last week', shown.filter((c) => daysAway(c.started_at) <= -7 && daysAway(c.started_at) > -14)],
    ['Earlier', shown.filter((c) => daysAway(c.started_at) <= -14)],
  ];
  const when = (iso: string) => { const n = daysAway(iso); return n === 0 ? 'today' : n === -1 ? 'yesterday' : n > -7 ? new Date(iso).toLocaleDateString('en-IN', { weekday: 'long' }) : shortDay(iso); };
  const row = (c: PastCall) => {
    const p = find(c.person_id);
    const missed = unanswered[c.status];
    const open = c.summary ? () => router.push(p?.me ? { pathname: '/family/[id]', params: { id: c.person_id } } : { pathname: '/call/[id]', params: { id: c.id } }) : missed ? () => router.push({ pathname: '/calling/[id]', params: { id: c.person_id } }) : undefined;
    return { key: c.id, title: `${p?.me ? 'You' : p?.name ?? 'Someone'}, ${when(c.started_at)}`, detail: c.summary || missed || (c.shared ? 'Nothing to note' : 'They keep their calls private'), left: p && <Face name={p.name} picture={p.picture} color={p.color} size={48} />, onPress: open };
  };
  return (
    <Screen title="Past calls" detail="What was said, and what was needed" {...calls} onRefresh={calls.refresh}>
      <Note tint="yellow" icon="month" title="The week at home" detail="Calls, medicines and what’s still needed" onPress={() => router.push('/week')} />
      {callers.length > 1 && <Choices options={[['', 'Everyone'], ...callers.map((p) => [p.id, p.me ? 'You' : p.name] as const)]} value={who} onChange={setWho} />}
      {!shown.length && <Empty title="No calls yet" detail="After someone talks to Pal and shares it with you, a short note shows here." />}
      {groups.map(([name, list]) => list.length > 0 && <React.Fragment key={name}><Heading>{name}</Heading><Rows items={list.map(row)} /></React.Fragment>)}
    </Screen>
  );
}
