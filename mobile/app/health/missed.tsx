import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking, View } from 'react-native';

import { unanswered } from '@/app/past-calls';
import { Face, Picture } from '@/components/Picture';
import { Button, Card, Done, Note, Pair, Problem, Screen, Steps, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Health, PersonDetail, Slot } from '@/lib/types';
import { clock } from '@/lib/when';
import { capital } from '@/lib/words';

export default function Missed() {
  const { person: id, medicine, slot } = useLocalSearchParams<{ person: string; medicine: string; slot: Slot }>();
  const router = useRouter();
  const health = useData<Health>(`/health/${id}`, 8000);
  const rings = useData<{ status: string; started_at: string }[]>(`/health/${id}/rings`, 8000);
  const person = useData<PersonDetail>(`/family/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const who = find(id);
  const name = who?.name ?? '';
  const m = health.data?.medicines.find((x) => x.id === medicine);
  const taken = m?.slots.find((x) => x.slot === slot)?.taken;
  const phone = person.data?.phone;
  const call = () => run('call', async () => { await Linking.openURL(`tel:${phone}`).catch(() => { throw new Error('This phone can’t make calls.'); }); });
  const took = () => run('took', async () => health.replace(await api.put(`/medicines/${medicine}/today`, { slot, taken: true })));
  const papa = who?.picture === 'papa' || /^(papa|appa|dad|baba)$/i.test(name);
  return (
    <Screen title={taken ? `${name} has taken it` : 'Not confirmed yet'} detail={m ? `${name}: ${m.name}, ${slot}` : undefined} right={who && <Face name={name} picture={who.picture} color={who.color} />} {...health} onRefresh={() => { health.refresh(); rings.refresh(); }}>
      <View style={{ alignItems: 'center' }}><Picture name={papa ? 'papacall' : 'phonecall'} width={230} height={191} /></View>
      {rings.data?.length ? <Steps steps={rings.data.map((r) => ({ title: `Pal rang at ${clock(r.started_at)}`, detail: unanswered[r.status] ?? 'They spoke', done: true }))} />
        : !taken && <Card><T v="lead">Pal hasn’t rung {name} today.</T><T soft>So this may only mean nobody has said so yet.</T></Card>}
      {taken ? <Done title={`${capital(slot)} dose taken`} /> : (
        <Pair>
          {phone ? <Button icon="phone" title={`Call ${name}`} onPress={call} /> : <Button icon="phone" title="Ask Pal to call" onPress={() => router.push({ pathname: '/calling/[id]', params: { id } })} />}
          <Button look="line" title="They took it" busy={busy === 'took'} disabled={!m} onPress={took} />
        </Pair>
      )}
      <Problem text={problem} />
      {!taken && <Note tint="yellow" icon="bell" title="Not sure about taking it late?" detail="Ask the doctor or pharmacist. Pal won’t guess." />}
    </Screen>
  );
}
