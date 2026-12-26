import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';

import { Face, Picture } from '@/components/Picture';
import { Button, Card, Choices, Done, Empty, Field, Holder, Item, Note, Problem, Rows, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { tint } from '@/lib/theme';
import type { Plan } from '@/lib/types';
import { ago, clock, clockOf, dayName } from '@/lib/when';
import { capital } from '@/lib/words';

/** A phone call to someone: before it, while it rings, and when nobody picked up. */
export default function Calling() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const plan = useData<Plan>(`/family/${id}/plan`, 5000);
  const { find, people } = useFamily();
  const { busy, problem, run } = useAction();
  const [again, setAgain] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const who = find(id);
  const name = who?.name ?? '';
  const p = plan.data;
  const last = p?.last_call;
  const missed = last && ['no_answer', 'busy', 'failed'].includes(last.status);
  const live = last?.status === 'ringing';

  const later = new Date(Date.now() + 3600000);
  later.setMinutes(0, 0, 0);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [h, m] = (who?.call_time || '18:00').split(':').map(Number);
  tomorrow.setHours(h, m, 0, 0);
  const other = people.find((x) => !x.me && x.id !== id && x.has_phone && x.place && x.place === who?.place);
  const when: [string, string][] = [];
  if (later.getHours() < 22 && later.getHours() > 7) when.push(['later', `Try again at ${clock(later.toISOString())}`]);
  when.push(['tomorrow', `Try tomorrow at ${clock(tomorrow.toISOString())}`]);
  if (other) when.push(['other', `Call ${other.name} instead`]);

  const ring = (person: string, called: string) => Alert.alert(`Ring ${called} now?`, 'Pal will call their phone. This is a paid call.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Ring', onPress: () => run('ring', async () => { await api.post('/calls/phone', { person_id: person }); if (person === id) await plan.load(); else router.replace({ pathname: '/calling/[id]', params: { id: person } }); }) },
  ]);
  const doThat = () => {
    if (again === 'other' && other) { ring(other.id, other.name); return; }
    const at = again === 'later' ? later : tomorrow;
    Alert.alert(`Ring ${name} at ${clock(at.toISOString())}${again === 'later' ? '' : ' tomorrow'}?`, 'Pal will call their phone then. This is a paid call.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Yes', onPress: () => run('plan', async () => { plan.replace(await api.post('/planned-calls', { person_id: id, at: at.toISOString() })); setAgain(''); }) },
    ]);
  };
  const addAsk = () => run('ask', async () => { await api.post('/messages', { to: [id], text: adding, kind: 'ask' }); setAdding(null); await plan.load(); });
  const askNearby = () => router.push({ pathname: '/chat', params: { say: `${name} isn’t picking up. Is anyone nearby?` } });

  const title = live ? `Pal is calling ${name}` : missed ? 'No answer' : `Pal’s next call to ${name}`;
  const detail = live && last ? `In ${languageName(who?.language ?? '')}, rang at ${clock(last.started_at)}` : missed && last ? `Pal rang ${name}, ${ago(last.started_at).toLowerCase()}` : p?.next_call ? `${dayName(p.next_call)}, ${clock(p.next_call)}` : 'No time set yet';
  return (
    <Screen title={title} detail={detail} right={!live && who && <Face name={name} picture={who.picture} color={who.color} />} {...plan} onRefresh={plan.refresh}>
      {p && (
        <>
          {live && <View style={{ alignItems: 'center' }}><Picture name={/^(papa|appa|dad|baba)$/i.test(name) || who?.picture === 'papa' ? 'papacall' : 'phonecall'} width={250} height={208} /></View>}
          {missed && <Note tint="yellow" art="keypad" title="This happens sometimes" detail={p.last_spoke ? `${name} last spoke to Pal ${ago(p.last_spoke).toLowerCase()}.` : `${name} hasn’t spoken to Pal yet.`} />}
          {missed && p.planned.length === 0 && !p.cannot_ring && <Choices label="What should Pal do?" options={when} value={again} onChange={setAgain} />}
          {p.planned.map((c) => (
            <Card key={c.id} tint="green">
              <Item onTint left={<Holder icon="clock" />} title={`Pal will ring at ${clock(c.at)}`} detail={`${dayName(c.at, true)}${c.reason ? `. ${c.reason}` : ''}`} />
              <Button small look="white" title="Don’t ring then" busy={busy === c.id} onPress={() => run(c.id, async () => plan.replace(await api.delete(`/planned-calls/${c.id}`)))} />
            </Card>
          ))}
          <Problem text={adding === null ? problem : null} />
          {missed && !!again && <Button title="Okay, do that" busy={busy === 'plan' || busy === 'ring'} onPress={doThat} />}
          {missed && (
            <Rows items={[
              { key: 'you', title: `Call ${name} yourself`, detail: 'See their page', left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push({ pathname: '/family/[id]', params: { id } }) },
              { key: 'near', title: 'Ask who’s nearby', detail: 'Write it in the family chat', left: <Holder icon="family" fill={tint.blue} />, onPress: askNearby },
            ]} />
          )}
          {!missed && (
            <>
              {p.first ? (
                <Card tint="yellow"><T v="label" soft>What Pal says first</T><T v="lead">“{p.greeting}”</T></Card>
              ) : (
                <Card>
                  <T v="strong" style={{ fontSize: 18 }}>What Pal will ask</T>
                  {p.asks.map((a, i) => <Item key={i} left={<Holder size={38} icon={a.kind === 'message' || a.kind === 'cheer' ? 'chat' : a.kind === 'ask' ? 'plus' : 'check'} fill={a.kind === 'goal' || a.kind === 'medicine' || a.kind === 'need' ? tint.green : tint.yellow} />} title={capital(a.text)} detail={a.kind === 'message' ? 'Your message' : a.kind === 'cheer' ? 'Your cheer' : a.kind === 'ask' ? 'You asked for this' : undefined} />)}
                  {!p.asks.length && <T soft>Just how they are. Add something below.</T>}
                </Card>
              )}
              <Note tint="lavender" icon="lock" title="You can’t listen in" detail={`${name} chooses what you see afterwards.`} />
              {p.cannot_ring && <Empty title="Pal can’t ring yet" detail={p.cannot_ring} />}
              {live && p.asks.some((a) => a.kind === 'ask') && <Done title="Noted for the next call" detail="This one has already started." />}
              {!p.first && <Button look="line" icon="plus" title="Add something to ask" onPress={() => setAdding('')} />}
              {!live && !p.cannot_ring && <Button icon="phone" title={`Ring ${name} now`} busy={busy === 'ring'} onPress={() => ring(id, name)} />}
              {!live && !p.auto_calls && !!who?.call_time && <T v="small" soft center>Regular calls at {clockOf(who.call_time)} are switched off on this server, so Pal rings only when someone asks.</T>}
            </>
          )}
        </>
      )}
      <Sheet title="Add something to ask" open={adding !== null} onClose={() => setAdding(null)}>
        <Field label={`What should Pal ask ${name}?`} value={adding ?? ''} onChangeText={setAdding} placeholder="Has the gas cylinder come?" autoFocus />
        <T v="small" soft>Pal says it is from you.</T>
        <Problem text={problem} />
        <Button title="Add it" busy={busy === 'ask'} disabled={!adding?.trim()} onPress={addAsk} />
      </Sheet>
    </Screen>
  );
}
