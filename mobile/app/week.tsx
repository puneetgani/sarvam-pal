import { useRouter } from 'expo-router';
import React from 'react';

import { Button, Card, Holder, Rows, Screen, T } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { useSpeech } from '@/hooks/useSpeech';
import { color, tint } from '@/lib/theme';
import type { WeekAtHome } from '@/lib/types';
import { both, capital, count } from '@/lib/words';

const PATH = '/week/speech';

/** The last seven days, only as far as each person shares them. */
export default function WeekScreen() {
  const router = useRouter();
  const week = useData<WeekAtHome>('/week');
  const { find } = useFamily();
  const speech = useSpeech();
  const w = week.data;
  const nameOf = (id: string) => find(id)?.name ?? 'Someone';
  const calls = w?.calls.reduce((n, c) => n + c.calls, 0) ?? 0;
  const missed = w?.calls.reduce((n, c) => n + c.missed, 0) ?? 0;
  const late = w?.medicines.filter((m) => m.missed.length) ?? [];
  const long = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
  return (
    <Screen title="The week at home" detail={w ? `${long(w.from)} to ${long(w.to)}` : 'Pal is putting it together'} {...week} onRefresh={week.refresh}>
      {w && (
        <>
          <Card tint="yellow"><T v="lead" style={{ fontSize: 22, lineHeight: 30 }}>{w.headline}</T></Card>
          <Rows items={[
            { key: 'calls', title: calls || missed ? `${count(calls, 'call')}${missed ? `, ${missed} not picked up` : ''}` : 'No calls shared with you', detail: w.calls.filter((c) => c.calls).map((c) => `${nameOf(c.person_id)} ${c.calls}`).join(', '), left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push('/past-calls') },
            ...(w.medicines.length ? [{ key: 'medicines', title: 'Medicines', detail: late.length ? late.map((m) => `${nameOf(m.person_id)}: ${m.missed.length} not confirmed`).join(', ') : 'None missed', left: <Holder art="pills" fill={tint.blue} />, onPress: () => router.push({ pathname: '/health/medicines', params: { person: (late[0] ?? w.medicines[0]).person_id } }) }] : []),
            { key: 'needs', title: w.needs.length ? `${count(w.needs.length, 'thing')} still needed` : 'Nothing needed', detail: both(w.needs.slice(0, 3).map((n, i) => (i ? n.toLowerCase() : capital(n)))), left: <Holder art="rice" fill={tint.pink} />, onPress: () => router.push('/needs') },
            ...(w.topic ? [{ key: 'topic', title: 'They talked most about', detail: capital(w.topic), left: <Holder art="laddu" fill={tint.lavender} /> }] : []),
          ]} />
          {!!w.say && <Card><T v="label" tone={color.coralDeep}>Something to say today</T><T v="lead">{w.say}</T></Card>}
          <Button icon={speech.playing ? 'stop' : 'play'} title={speech.playing ? 'Stop' : 'Hear it instead'} onPress={() => speech.toggle(PATH)} />
          <T v="small" soft center>It shows in What’s new every Tuesday.</T>
        </>
      )}
    </Screen>
  );
}
