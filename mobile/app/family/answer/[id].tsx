import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking, View } from 'react-native';

import { callDays } from '@/app/family/[id]';
import { Face } from '@/components/Picture';
import { Button, Card, Heading, Holder, Item, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import type { PersonDetail, Plan } from '@/lib/types';
import { ago, clockOf } from '@/lib/when';

/** What someone said when Pal first rang them and asked. */
export default function TheirAnswer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const person = useData<PersonDetail>(`/family/${id}`, 8000);
  const plan = useData<Plan>(`/family/${id}/plan`);
  const { find } = useFamily();
  const { problem, run } = useAction();
  const p = person.data;
  const face = (size: number, ring = 0) => p && <Face name={p.name} picture={find(id)?.picture} color={p.color} size={size} ring={ring} />;
  if (p?.consent === 'yes') {
    return (
      <Screen bar={false} tone={color.blush} {...person} onRefresh={person.refresh}>
        <View style={{ alignItems: 'center', gap: 14 }}>{face(170, 6)}<T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 39 }}>{p.name} said yes!</T><T soft center style={{ fontSize: 18 }}>{p.call_time && plan.data?.auto_calls ? `Pal will ring at ${clockOf(p.call_time)}, ${callDays(p.call_days).toLowerCase().replace('sundays', 'Sundays').replace('mondays, wednesdays', 'Mondays, Wednesdays').replace('fridays', 'Fridays')}, in ${languageName(p.language)}.` : `Pal can ring them now, in ${languageName(p.language)}.`}</T></View>
        {!!p.said_yes && <Card tint={p.color}><Item onTint left={face(40, 2.5)} title={p.name} /><T v="lead">“{p.said_yes}”</T></Card>}
        <Card><Item left={<Holder icon="lock" fill={tint.lavender} />} title="They hear nothing about you yet" detail="Choose what Pal may tell them." /></Card>
        <Button title="Choose what to share" onPress={() => router.replace('/family/who')} />
        <Button look="white" icon="mic" title="Say welcome" onPress={() => router.push({ pathname: '/record', params: { voice: id } })} />
      </Screen>
    );
  }
  return (
    <Screen title={p?.consent === 'no' ? `${p.name} said not now` : `${p?.name ?? ''} hasn’t answered yet`} detail={plan.data?.last_call ? `Pal rang them ${ago(plan.data.last_call.started_at).toLowerCase()}` : undefined} right={face(52)} {...person} onRefresh={person.refresh}>
      {p?.consent === 'no' && (
        <>
          <Card><Item left={<Holder icon="phone" fill={tint.green} />} title="Pal won’t ring them again" detail="It kept nothing they said on that call." /></Card>
          <Heading>You could still</Heading>
          <Rows items={[
            { key: 'call', title: 'Call them yourself', detail: 'It may just be a new voice', left: <Holder icon="phone" fill={tint.blue} />, onPress: p.phone ? () => run('dial', async () => { await Linking.openURL(`tel:${p.phone}`).catch(() => { throw new Error('This phone can’t make calls.'); }); }) : undefined },
            { key: 'invite', title: 'Invite someone else', left: <Holder icon="family" fill={tint.lavender} />, onPress: () => router.push('/family/invite') },
          ]} />
          <Problem text={problem} />
        </>
      )}
      {p && !p.consent && <Button look="line" title="See their invitation" onPress={() => router.replace({ pathname: '/family/waiting/[id]', params: { id } })} />}
      <Button title="Okay" onPress={() => router.dismissTo('/family')} />
    </Screen>
  );
}
