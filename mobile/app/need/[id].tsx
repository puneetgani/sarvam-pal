import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';

import { Face, Picture, pictureFor } from '@/components/Picture';
import { Button, Card, Choices, Done, Facts, Field, Item, Pair, Problem, RoundButton, Screen, Sheet } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { NeedDetail } from '@/lib/types';
import { ago, shortDay } from '@/lib/when';
import { capital } from '@/lib/words';

export default function NeedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const need = useData<NeedDetail>(`/needs/${id}`);
  const { find, me, people } = useFamily();
  const { busy, problem, run } = useAction();
  const [edit, setEdit] = useState<{ item: string; quantity: string } | null>(null);
  const [asked, setAsked] = useState('');
  const [asking, setAsking] = useState(false);
  const n = need.data;
  const nameOf = (i: string | null) => (i === me?.id ? 'You' : find(i)?.name ?? 'Someone');
  const mine = n?.claimed_by === me?.id;
  const by = find(n?.claimed_by);
  const change = (key: string, body: object) => run(key, async () => { await api.patch(`/needs/${id}`, body); setEdit(null); await need.load(); });
  const remove = () => Alert.alert(`Remove ${n?.item}?`, 'It goes away for everyone.', [
    { text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run('remove', async () => { await api.delete(`/needs/${id}`); router.back(); }) },
  ]);
  const ask = (person: string) => run('ask', async () => {
    const what = [n!.item, n!.quantity].filter(Boolean).join(', ');
    await api.post('/messages', { to: [person], text: `Can you get ${what} for ${n!.for_id === me?.id ? 'me' : n!.for_id === person ? 'yourself' : nameOf(n!.for_id)}?` });
    setAsked(nameOf(person));
    setAsking(false);
  });
  const others = people.filter((p) => !p.me);
  return (
    <Screen title={n ? [capital(n.item), n.quantity].filter(Boolean).join(', ') : ''} detail={n ? `For ${n.for_id === me?.id ? 'you' : nameOf(n.for_id)}` : undefined} right={n && n.status !== 'done' && <RoundButton icon="more" label="Change it" onPress={() => setEdit({ item: n.item, quantity: n.quantity })} />} {...need} onRefresh={need.refresh}>
      {n && (
        <>
          <Card tint="yellow" style={{ alignItems: 'center', paddingVertical: 24 }}><Picture name={pictureFor(n.item)} width={108} /></Card>
          <Facts rows={[
            ['How much', n.quantity || 'Not said'],
            ['Added by', `${nameOf(n.added_by)}, ${ago(n.created_at).toLowerCase()}`],
            ['Last bought', n.last_bought ? `${shortDay(n.last_bought)}${n.last_by ? `, by ${nameOf(n.last_by).replace('You', 'you')}` : ''}` : 'Not on Pal before'],
          ]} />
          <Problem text={edit ? null : problem} />
          {n.status === 'open' && (
            <>
              <Pair>
                <Button title="I’ll get it" busy={busy === 'take'} onPress={() => change('take', { status: 'claimed' })} />
                <Button look="line" title="Send to a shop" onPress={() => router.push({ pathname: '/basket', params: { only: n.id } })} />
              </Pair>
              {others.length === 1 && <Button look="line" title={`Ask ${others[0].name} to get it`} busy={busy === 'ask'} onPress={() => ask(others[0].id)} />}
              {others.length > 1 && !asking && <Button look="line" title="Ask someone to get it" onPress={() => setAsking(true)} />}
              {asking && <Choices label="Who should Pal ask?" options={others.map((p) => [p.id, p.name] as const)} value="" onChange={ask} />}
              {!!asked && <Done title={`Pal will ask ${asked}`} detail="It shows in their app now, or on their next call." />}
            </>
          )}
          {n.status === 'claimed' && (
            <>
              <Card tint={by?.color ?? 'blue'}><Item onTint left={by && <Face name={by.name} picture={by.picture} color={by.color} size={48} ring={2.5} />} title={mine ? 'You’re getting this' : `${nameOf(n.claimed_by)} is getting this`} detail="Everyone can see that it’s taken." /></Card>
              {n.order_id && <Button look="line" title="Follow the shop list" onPress={() => router.push({ pathname: '/order/[id]', params: { id: n.order_id! } })} />}
              {mine && !n.order_id && <Pair><Button title="Got it" busy={busy === 'done'} onPress={() => change('done', { status: 'done' })} /><Button look="line" title="I can’t now" busy={busy === 'open'} onPress={() => change('open', { status: 'open' })} /></Pair>}
            </>
          )}
          {n.status === 'done' && <Done title="Sorted" detail={`${nameOf(n.claimed_by)} got it.`} />}
        </>
      )}
      <Sheet title="Change it" open={!!edit} onClose={() => setEdit(null)}>
        {edit && (
          <>
            <Field label="What is needed?" value={edit.item} onChangeText={(item) => setEdit({ ...edit, item })} />
            <Field label="How much?" value={edit.quantity} onChangeText={(quantity) => setEdit({ ...edit, quantity })} placeholder="5 kg" />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'edit'} disabled={!edit.item.trim()} onPress={() => change('edit', edit)} />
            <Button look="line" tone={color.coralDeep} title="Remove from the list" onPress={() => { setEdit(null); setTimeout(remove, 400); }} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
