import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Done, Item, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Alarm } from '@/lib/types';
import { ago } from '@/lib/when';
import { both } from '@/lib/words';

export default function Urgent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const alarm = useData<Alarm>(`/alarms/${id}`, 5000);
  const { me, find } = useFamily();
  const router = useRouter();
  const { busy, problem, run } = useAction();
  const a = alarm.data;
  const dial = (n: string) => run('dial', async () => { await Linking.openURL(`tel:${n}`).catch(() => { throw new Error(`This phone can’t make calls. Ring ${n} from another one.`); }); });
  const near = a?.nearby.filter((p) => p.id !== me?.id) ?? [];
  return (
    <Screen tone={color.alarm} title={a ? `${a.person.name} needs help` : 'Someone needs help'} detail={a ? `Told Pal: ${ago(a.created_at).toLowerCase()}` : undefined} right={a && <Face name={a.person.name} picture={a.person.picture} color={a.person.color} ring={3} />} {...alarm} onRefresh={alarm.refresh}>
      {a && (
        <>
          <Card><T v="label" soft>{a.person.name} told Pal</T><T v="lead" style={{ fontSize: 22, lineHeight: 30 }}>“{a.text}”</T></Card>
          {!!a.person.phone && <Button icon="phone" title={`Call ${a.person.name} now`} onPress={() => dial(a.person.phone)} />}
          <Button icon="phone" title="Call 112 for an ambulance" onPress={() => dial('112')} style={{ backgroundColor: color.coralDeep }} />
          <Problem text={problem} />
          {near.length > 0 && (
            <Card tint="yellow">
              {near.map((p) => <Item key={p.id} onTint left={<Face name={p.name} picture={p.picture} color={p.color} size={46} />} title={`${p.name} lives in ${p.place} too`} detail={p.told ? 'Pal has told them in the app. Ring them to be sure.' : 'Pal has not told them. Ring them yourself.'} />)}
            </Card>
          )}
          {a.handled_by ? <Done title={a.handled_by.id === me?.id ? 'You’ve got it' : `${a.handled_by.name} is handling it`} detail="Everyone Pal told can see this." />
            : <Button look="white" title="I’m handling it" busy={busy === 'mine'} onPress={() => run('mine', async () => { await api.post(`/alarms/${id}/handled`); router.replace({ pathname: '/urgent/handled/[id]', params: { id } }); })} />}
          {a.handled_by && <Button look="white" title="See what’s happening" onPress={() => router.replace({ pathname: '/urgent/handled/[id]', params: { id } })} />}
          <View style={{ paddingHorizontal: 20 }}><T soft center>This shows to everyone {a.person.name} trusts until one person says they’ve got it. {a.rung.length ? `Pal rang ${both(a.rung.map((p) => (p === me?.id ? 'you' : find(p)?.name ?? '')).filter(Boolean))}.` : 'Pal has not rung anyone.'}</T></View>
        </>
      )}
    </Screen>
  );
}
