import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Badge, Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Item, OrSay, Pair, Problem, RoundButton, s, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { dosesOf, paperName } from '@/lib/health';
import { color } from '@/lib/theme';
import type { Doc, Health, HealthOverview, Medicine } from '@/lib/types';
import { clock, dayName, shortDay } from '@/lib/when';
import { both, quiet } from '@/lib/words';

type Kind = Doc['kind'];

export default function HealthScreen() {
  const params = useLocalSearchParams<{ person?: string }>();
  const router = useRouter();
  const { people, me } = useFamily();
  const overview = useData<HealthOverview>('/health');
  const [picked, setPicked] = useState<string | null>(params.person ?? null);
  // Open on whoever has medicines to keep an eye on, and on me if nobody does.
  const open = overview.data?.find((x) => x.person_id !== me?.id && x.due > 0)?.person_id ?? me?.id;
  const id = picked ?? (overview.data || overview.error ? open : null) ?? null;
  const seen = people.filter((p) => overview.data?.some((x) => x.person_id === p.id));
  const person = people.find((p) => p.id === id);
  const health = useData<Health>(id ? `/health/${id}` : null, 4000);
  const { busy, problem, run } = useAction();
  const h = health.data?.person.id === id ? health.data : null; // never show one person's papers under another's name
  const due = dosesOf(h?.medicines ?? []);
  const taken = due.filter((x) => x.taken).length;
  const ifNeeded = (h?.medicines ?? []).filter((m) => !m.slots.length);
  const mine = id === me?.id;

  const mark = (m: Medicine, slot: string) => run(m.id, async () => {
    const now = m.slots.find((x) => x.slot === slot)?.taken;
    health.replace(await api.put(`/medicines/${m.id}/today`, { slot, taken: now ? null : true }));
  });
  const careDone = (c: Health['care'][number]) => Alert.alert('Take this off the list?', c.text, [
    { text: 'Keep', style: 'cancel' }, { text: 'Take it off', onPress: () => run(c.id, async () => { await api.delete(`/care/${c.id}`); await health.load(); }) },
  ]);
  const scan = (kind: Kind) => router.push({ pathname: '/health/scan', params: { person: id ?? '', kind } });
  const list = () => router.push({ pathname: '/health/medicines', params: { person: id ?? '' } });

  const names = h?.shared_with.map((n) => (n === me?.name ? 'you' : n)) ?? [];
  const sharing = h && (names.length ? `Shared with ${both([...names].sort((a, b) => Number(b === 'you') - Number(a === 'you')))}` : 'Only you can see this');

  return (
    <Screen title={!person || mine ? 'Your health' : `${person.name}’s health`} detail={sharing ?? undefined} right={person && <Pressable accessibilityRole="button" accessibilityLabel="Whose health? Choose someone" onPress={() => router.push('/health/people')}><Face name={person.name} picture={person.picture} color={person.color} /></Pressable>}
      loading={!h && !health.error} onRefresh={health.refresh} refreshing={health.refreshing}>
      {seen.length > 1 && <Choices options={seen.map((p) => [p.id, p.me ? 'You' : p.name] as const)} value={id ?? ''} onChange={setPicked} />}
      {health.error && <Empty title={health.error} detail="They can choose who sees it under Family, What Pal may share." />}
      <Problem text={problem} />
      {h && (
        <>
          <Card style={{ paddingVertical: 10, gap: 0 }}>
            <View style={[s.row, { minHeight: 36 }]}>
              <T v="strong" style={{ flex: 1, fontSize: 18 }}>Medicines today</T>
              {due.length > 0 && <T v="label" tone={color.teal}>{taken} of {due.length} taken</T>}
            </View>
            {!due.length && <T v="small" soft style={{ paddingBottom: 8 }}>None on the list yet. Scan a prescription, or add one by hand.</T>}
            {due.map(({ m, slot, when, taken: done }) => (
              <Pressable key={m.id + slot} accessibilityRole="checkbox" accessibilityState={{ checked: !!done }} accessibilityLabel={`${m.name}, ${when}`} onPress={() => mark(m, slot)} style={({ pressed }) => [s.row, s.ruled, { minHeight: 50, paddingVertical: 6 }, pressed && { opacity: 0.6 }]}>
                <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: done ? color.teal : color.off, backgroundColor: done ? color.teal : color.white, alignItems: 'center', justifyContent: 'center' }}>{done && <Icon name="check" size={18} tone={color.white} width={3} />}</View>
                <T v="strong" style={{ flex: 1 }}>{[m.name, m.dose].filter(Boolean).join(', ')}</T>
                <T v="small" soft>{done === false ? `${when}, missed` : when}</T>
              </Pressable>
            ))}
            {ifNeeded.length > 0 && <T v="small" soft style={{ paddingTop: 10 }}>Only if needed: {both(ifNeeded.map((m) => [m.name, m.dose].filter(Boolean).join(', ')))}</T>}
            <Pressable accessibilityRole="button" onPress={h.medicines.length ? list : () => router.push({ pathname: '/health/add', params: { person: id ?? '' } })} style={{ minHeight: 44, justifyContent: 'center' }}>
              <T v="label" tone={color.teal}>{h.medicines.length ? 'See the week, or change the list' : 'Add a medicine'}</T>
            </Pressable>
          </Card>
          <Row tint="blue" picture="calendar" title={h.next_visit ? `Next visit: ${dayName(h.next_visit.starts_at, true)}, ${clock(h.next_visit.starts_at)}` : 'No visit planned'} detail={h.next_visit ? [h.next_visit.title, h.next_visit.place].filter(Boolean).join(', ') : 'Find a time and book one'} onPress={() => router.push(h.next_visit ? { pathname: '/visit/[id]', params: { id: h.next_visit.id } } : { pathname: '/visit/book', params: { person: id ?? '' } })} />
          {h.care.length > 0 && (
            <Card style={{ paddingVertical: 10, gap: 0 }}>
              <T v="strong" style={{ fontSize: 18, minHeight: 32 }}>Care at home</T>
              {h.care.map((c, i) => (
                <View key={c.id} style={[s.row, { minHeight: 50, paddingVertical: 8 }, i < h.care.length - 1 && s.ruled]}>
                  <View style={{ flex: 1 }}><T v="said">{c.text}</T>{!!c.ends && <T v="small" soft>Until {shortDay(c.ends)}</T>}</View>
                  <RoundButton icon="close" size={36} label={`Take off the list: ${c.text}`} busy={busy === c.id} onPress={() => careDone(c)} />
                </View>
              ))}
            </Card>
          )}
          {h.documents.map((d) => (
            <Row key={d.id} tint={d.kind === 'prescription' ? 'lavender' : 'yellow'} picture={d.kind === 'prescription' ? 'pills' : 'report'} title={`${quiet(d.title) || paperName[d.kind]}, ${shortDay(d.created_at)}`}
              detail={d.status === 'reading' ? 'Pal is reading it' : d.status === 'failed' ? 'Pal could not read it' : !d.checked ? 'Check that Pal read it right' : d.kind === 'report' ? 'Explained in plain words' : d.kind === 'prescription' ? 'Medicines and times' : d.planned ? 'Ask Pal about it' : 'See what needs care, and set up the plan'}
              onPress={() => router.push(d.checked || d.status !== 'ready' ? { pathname: d.kind === 'discharge' ? '/document/ask/[id]' : '/document/[id]', params: { id: d.id } } : { pathname: '/document/check/[id]', params: { id: d.id } })} />
          ))}
          <Pair>
            <Button icon="scan" title="Scan a report" onPress={() => scan('report')} />
            <Button look="line" title="Scan prescription" onPress={() => scan('prescription')} />
          </Pair>
          <Button look="line" icon="scan" title="Add a hospital discharge summary" onPress={() => scan('discharge')} />
          <Pair>
            <Button look="line" title="Emergency card" onPress={() => router.push({ pathname: '/health/card', params: { person: id ?? '' } })} />
            <Button look="line" title="BP at home" onPress={() => router.push({ pathname: '/health/bp', params: { person: id ?? '' } })} />
          </Pair>
          <OrSay>{mine ? 'Or say “Pal, I took my medicine.”' : `Or say “Pal, did ${person?.name} take the medicine?”`}</OrSay>
        </>
      )}
    </Screen>
  );
}

function Row({ tint: t, picture, title, detail, onPress }: { tint: 'blue' | 'yellow' | 'lavender'; picture: 'calendar' | 'report' | 'pills'; title: string; detail: string; onPress: () => void }) {
  return <Card tint={t} onPress={onPress} label={`${title}. ${detail}`} style={{ paddingVertical: 14 }}><Item big onTint left={<Badge name={picture} />} title={title} detail={detail} right={<Icon name="next" size={20} />} /></Card>;
}
