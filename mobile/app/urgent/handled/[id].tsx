import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Choices, Done, Problem, Screen, Steps, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Alarm } from '@/lib/types';
import { clock } from '@/lib/when';
import { both } from '@/lib/words';

/** Someone has said they're handling it. Who is going, and what is left to do. */
export default function UrgentHandled() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const alarm = useData<Alarm>(`/alarms/${id}`, 5000);
  const { me, find } = useFamily();
  const { busy, problem, run } = useAction();
  const a = alarm.data;
  const by = a?.handled_by;
  const mine = by?.id === me?.id;
  const name = a?.person.name ?? '';
  const going = a?.coming.find((c) => c.person_id === me?.id);
  const dial = (n: string) => run('dial', async () => { await Linking.openURL(`tel:${n}`).catch(() => { throw new Error(`This phone can’t make calls. Ring ${n} from another one.`); }); });
  const rung = both((a?.rung ?? []).map((p) => (p === me?.id ? 'you' : find(p)?.name ?? '')).filter(Boolean));
  return (
    <Screen title={mine ? 'You’ve got this' : by ? `${by.name} has got this` : 'Nobody has it yet'} detail={by ? `Everyone ${name} trusts can see it` : undefined} right={a && <Face name={name} picture={a.person.picture} color={a.person.color} />} {...alarm} onRefresh={alarm.refresh}>
      {a && (
        <>
          <Steps steps={[
            { title: `${name} needs help`, detail: `Told Pal at ${clock(a.created_at)}: “${a.text}”`, done: true },
            ...(rung ? [{ title: `Pal rang ${rung}`, done: true }] : []),
            { title: by ? `${mine ? 'You’re' : `${by.name} is`} handling it` : 'Someone handles it', detail: by ? [a.handled_at && clock(a.handled_at), a.ringing ? 'Pal stopped ringing the others' : ''].filter(Boolean).join('. ') : undefined, done: !!by },
            ...a.coming.map((c) => ({ title: `${c.person_id === me?.id ? 'You’re' : `${find(c.person_id)?.name ?? 'Someone'} is`} going there`, detail: new Date(c.at) > new Date() ? `Reaches around ${clock(c.at)}` : 'Should be there by now', done: true })),
            { title: a.ok_at ? `${name} is all right` : `Make sure ${name} is all right`, detail: a.ok_at ? clock(a.ok_at) : 'Ring again in a while', done: !!a.ok_at },
          ]} />
          <Problem text={problem} />
          {!a.ok_at && (
            <>
              {!!a.person.phone && <Button icon="phone" title={`Call ${name}`} onPress={() => dial(a.person.phone)} />}
              <Button icon="phone" title="Call 112 for an ambulance" style={{ backgroundColor: color.coralDeep }} onPress={() => dial('112')} />
              {!going && <Choices label="Are you going there? Say when you’ll reach." options={[['10', '10 minutes'], ['30', 'Half an hour'], ['60', 'An hour'], ['180', '3 hours']]} value="" onChange={(m) => run('coming', async () => alarm.replace(await api.post(`/alarms/${id}/coming`, { minutes: Number(m) })))} />}
              <Button look="line" icon="mic" title="Tell the family what’s happening" onPress={() => router.push('/record')} />
              <Button look="line" title={`${name} is all right now`} busy={busy === 'ok'} onPress={() => run('ok', async () => { alarm.replace(await api.post(`/alarms/${id}/ok`)); })} />
              <T v="small" soft center>Pal hasn’t arranged another call. Ring {name} yourself, or ask Pal to.</T>
            </>
          )}
          {a.ok_at && <><Done title="That’s a relief" detail="Everyone who was told can see it." /><Button title="Back home" onPress={() => router.dismissTo('/')} /></>}
        </>
      )}
    </Screen>
  );
}
