import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Holder, Item, Note, Screen, T, Tick } from '@/components/ui';
import { Week } from '@/components/Week';
import { useData, useFamily } from '@/hooks/useData';
import { dosesOf } from '@/lib/health';
import { color } from '@/lib/theme';
import type { Goal, Health, HealthOverview, MedicineDay } from '@/lib/types';
import { capital, days } from '@/lib/words';

/** What I may see of someone's health, and how to ask for more. */
export default function SharedHealth() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const router = useRouter();
  const overview = useData<HealthOverview>('/health');
  const seen = !!overview.data?.some((x) => x.person_id === id);
  const health = useData<Health>(seen ? `/health/${id}` : null);
  const week = useData<MedicineDay[]>(seen ? `/health/${id}/week` : null);
  const goals = useData<Goal[]>('/goals');
  const { find } = useFamily();
  const who = find(id);
  const name = who?.name ?? '';
  const doses = dosesOf(health.data?.medicines ?? []);
  const missed = (week.data ?? []).reduce((n, d) => n + d.missed.length, 0);
  const walks = (goals.data ?? []).filter((g) => g.person_id === id && g.progress_shared && g.week.some(Boolean)).slice(0, 2);
  const ask = () => router.push({ pathname: '/send', params: { to: id, text: 'Would you like to share your health with me, so I can help with medicines and visits? You can say no.' } });
  return (
    <Screen title={`${name}’s health`} detail={seen ? 'They share this with you' : 'They keep this private'} right={who && <Face name={name} picture={who.picture} color={who.color} />} {...overview} onRefresh={overview.refresh}>
      {doses.length > 0 && (
        <Card>
          <View style={{ flexDirection: 'row' }}><T v="strong" style={{ flex: 1, fontSize: 18 }}>Medicines today</T><T v="label" tone={color.teal}>{doses.filter((d) => d.taken).length} of {doses.length} taken</T></View>
          {doses.map((d) => <View key={d.m.id + d.slot} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Tick on={!!d.taken} /><T v="said" style={{ flex: 1 }}>{d.m.name}</T><T v="small" soft>{d.when}</T></View>)}
        </Card>
      )}
      {doses.length > 0 && week.data && <Card><T v="strong">Last 7 days</T><View style={{ flexDirection: 'row' }}><Week days={week.data.map((d) => d.due > 0 && d.taken >= d.due)} off={color.rule} /></View><T v="small" soft>{missed ? `${missed} not confirmed.` : 'Nothing missed.'}</T></Card>}
      {seen ? <Button title="Visits, reports and medicines" onPress={() => router.push({ pathname: '/health', params: { person: id } })} /> : overview.data && (
        <Card tint="lavender">
          <Item onTint left={<Holder icon="lock" />} title="Medicines, visits and reports are private" detail={`${name} decides. Pal can ask for you.`} />
          <Button small look="white" title={`Ask ${name}`} onPress={ask} style={{ alignSelf: 'flex-start' }} />
        </Card>
      )}
      {walks.map((g) => <Note key={g.id} tint="pink" art="goals" title={capital(g.title)} detail={g.streak > 1 ? `${days(g.streak)} in a row` : `${days(g.week.filter(Boolean).length)} this past week`} onPress={() => router.push({ pathname: '/goal/[id]', params: { id: g.id } })} />)}
    </Screen>
  );
}
