import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, Share } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Note, Problem, Screen, Steps, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { PersonDetail, Plan } from '@/lib/types';
import { clock, dayName } from '@/lib/when';

export default function Waiting() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const person = useData<PersonDetail>(`/family/${id}`);
  const plan = useData<Plan>(`/family/${id}/plan`, 6000);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const p = person.data;
  const q = plan.data;
  const name = p?.name ?? '';
  const rung = !!q?.last_call;
  const said = q?.consent;
  const planned = q?.planned[0];

  const ring = () => Alert.alert(`Ring ${name} now?`, 'Pal will call their phone. This is a paid call.', [
    { text: 'Not now', style: 'cancel' }, { text: 'Ring', onPress: () => run('ring', async () => { await api.post('/calls/phone', { person_id: id }); router.push({ pathname: '/calling/[id]', params: { id } }); }) },
  ]);
  const evening = () => {
    const at = new Date();
    at.setHours(18, 30, 0, 0);
    if (at < new Date()) at.setDate(at.getDate() + 1);
    Alert.alert(`Ring ${name} ${dayName(at.toISOString()).toLowerCase()} at 6:30 pm?`, 'Pal will call their phone then. This is a paid call.', [
      { text: 'Not now', style: 'cancel' }, { text: 'Yes', onPress: () => run('plan', async () => plan.replace(await api.post('/planned-calls', { person_id: id, at: at.toISOString() }))) },
    ]);
  };
  const takeBack = () => Alert.alert(`Take back ${name}’s invitation?`, 'They are removed from the family, with anything saved about them.', [
    { text: 'Keep', style: 'cancel' }, { text: 'Take it back', style: 'destructive', onPress: () => run('back', async () => { await api.delete(`/family/${id}`); router.dismissTo('/family'); }) },
  ]);
  return (
    <Screen title={said === 'yes' ? `${name} said yes` : said === 'no' ? `${name} said no` : `Waiting for ${name}`} detail="You invited them" right={p && <Face name={name} picture={find(id)?.picture} color={p.color} />} {...person} onRefresh={person.refresh}>
      {p && q && (
        <>
          {p.has_phone ? (
            <Steps steps={[
              { title: 'You added their number', done: true },
              { title: rung ? 'Pal rang them' : planned ? `Pal rings ${dayName(planned.at).toLowerCase()} at ${clock(planned.at)}` : 'Pal rings them', detail: rung || planned ? undefined : 'When you say so', done: rung },
              { title: said === 'no' ? 'They said no' : 'They say yes and join', done: !!said },
            ]} />
          ) : (
            <Steps steps={[{ title: 'You made an invitation', done: true }, { title: 'They type in the code', detail: 'Under “I was invited”', done: false }]} />
          )}
          {p.has_phone && !said && <Card tint="yellow"><T v="label" soft>What Pal says first, in their language</T><T v="lead">“{q.greeting}”</T></Card>}
          {p.has_phone && <Note tint="lavender" icon="lock" title={said === 'no' ? 'Pal won’t ring them again' : 'If they say no, that’s fine'} detail={said === 'no' ? 'You can still talk to them yourself.' : 'Pal won’t call them again, and keeps nothing they said.'} />}
          {p.code && (
            <Card>
              <T v="label" soft>{p.has_phone ? 'If they want the app too' : 'Their invite code'}</T>
              <T v="big" selectable accessibilityLabel={`Code ${[...p.code].join(' ')}`} style={{ letterSpacing: 2 }}>{p.code}</T>
              <Button small look="line" title="Send the code" onPress={() => Share.share({ message: `Join our family on Pal. Your invite code is ${p.code}` })} />
            </Card>
          )}
          <Problem text={problem} />
          {!!said && <Button title={said === 'yes' ? 'See what they said' : 'What you can do now'} onPress={() => router.replace({ pathname: '/family/answer/[id]', params: { id } })} />}
          {p.has_phone && said !== 'no' && !rung && !planned && !q.cannot_ring && <Button title="Ring them at 6:30 pm" busy={busy === 'plan'} onPress={evening} />}
          {p.has_phone && said !== 'no' && !q.cannot_ring && <Button look="line" icon="phone" title={planned ? 'Call them now instead' : 'Call them now'} busy={busy === 'ring'} onPress={ring} />}
          {!!q.cannot_ring && said !== 'no' && p.has_phone && <T v="small" soft center>{q.cannot_ring}</T>}
          <Button look="white" tone={color.coralDeep} style={{ backgroundColor: 'transparent' }} title="Take back the invitation" busy={busy === 'back'} onPress={takeBack} />
        </>
      )}
    </Screen>
  );
}
