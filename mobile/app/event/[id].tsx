import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';

import { reminds } from '@/app/event/add';
import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Card, Choices, Facts, Field, Holder, Item, Note, Pair, Problem, RoundButton, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { CalendarEvent } from '@/lib/types';
import { clock, longDay } from '@/lib/when';
import { eventArt, travels } from '@/lib/words';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const event = useData<CalendarEvent>(`/events/${id}`);
  const { find, people, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [going, setGoing] = useState(false);
  const [take, setTake] = useState<string | null>(null);
  const e = event.data;
  const who = find(e?.person_id);
  const ahead = !!e && new Date(e.starts_at) > new Date();
  const change = (key: string, body: object) => run(key, async () => { event.replace(await api.patch(`/events/${id}`, body)); setGoing(false); setTake(null); });
  const remove = () => Alert.alert(`Remove ${e?.title}?`, 'It goes away for everyone.', [
    { text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run('remove', async () => { await api.delete(`/events/${id}`); router.back(); }) },
  ]);
  const withName = e?.with_id ? (e.with_id === me?.id ? 'You' : find(e.with_id)?.name ?? '') : 'No one yet';
  const others = people.filter((p) => p.id !== e?.person_id);
  const ride = e?.ride_by ? (e.ride_by === me?.id ? 'You’re arranging it' : `${find(e.ride_by)?.name} is arranging it`) : '';
  return (
    <Screen title={e?.title ?? ''} detail={e ? `${longDay(e.starts_at)}, ${clock(e.starts_at)}` : undefined} right={who ? <Face name={who.name} picture={who.picture} color={who.color} /> : e && <Holder art={eventArt(e.title)} fill={tint.yellow} />} {...event} onRefresh={event.refresh}>
      {e && (
        <>
          <Facts rows={[
            ['Where', e.place || 'Not said'],
            ...(who ? [[who.me ? 'Going with you' : 'Going along', withName] as [string, string]] : [['Who', 'Everyone'] as [string, string]]),
            ['Pal reminds', reminds.find(([k]) => k === e.remind)?.[1] ?? 'No reminder'],
            ...(e.note ? [['Note', e.note] as [string, string]] : []),
          ]} />
          {who && ahead && !e.with_id && !going && <Button look="line" title={who.me ? 'Who is going with you?' : `Who is going with ${who.name}?`} onPress={() => setGoing(true)} />}
          {going && <Choices label="Going along" options={others.map((p) => [p.id, p.me ? 'Me' : p.name] as const)} value="" onChange={(with_id) => change('with', { with_id })} />}
          {ahead && travels(e.title) && <Note tint="blue" art="train" title="Look up trains" detail="Then add the time you choose here" onPress={() => router.push({ pathname: '/trains/[id]', params: { id } })} />}
          {ahead && who && !travels(e.title) && !!e.place && (
            e.ride_by ? <Note art="car" title={ride} detail="Tap to change" onPress={() => router.push({ pathname: '/ride/[id]', params: { id } })} />
              : <Card tint="yellow"><Item onTint left={<Holder art="car" />} title={who.me ? 'Do you have a ride?' : `Does ${who.name} have a ride?`} detail="No one is arranging one yet." /><Button small title="Sort out a ride" onPress={() => router.push({ pathname: '/ride/[id]', params: { id } })} /></Card>
          )}
          {e.kind === 'visit' && e.health_shared && <Note tint="lavender" art="health" title="Get ready for the visit" detail={e.questions.length ? `${e.questions.length} to ask the doctor` : 'Write down what to ask'} onPress={() => router.push({ pathname: '/visit/[id]', params: { id } })} />}
          {e.health_shared && (
            <Card>
              <T v="strong" style={{ fontSize: 18 }}>To take along</T>
              {e.take.map((x) => (
                <View key={x} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Icon name="check" size={20} tone={color.teal} /><T v="said" style={{ flex: 1 }}>{x}</T>
                  <RoundButton icon="close" size={32} fill="transparent" tone={color.soft} label={`Take ${x} off`} onPress={() => change('take', { take: e.take.filter((y) => y !== x) })} />
                </View>
              ))}
              {!e.take.length && <T soft>Nothing yet.</T>}
              <Button small look="line" icon="plus" title="Add something" onPress={() => setTake('')} style={{ alignSelf: 'flex-start' }} />
            </Card>
          )}
          <Problem text={take === null ? problem : null} />
          <Pair><Button look="line" title="Change it" onPress={() => router.push({ pathname: '/event/add', params: { id } })} /><Button look="line" tone={color.coralDeep} title="Remove" busy={busy === 'remove'} onPress={remove} /></Pair>
        </>
      )}
      <Sheet title="Something to take" open={take !== null} onClose={() => setTake(null)}>
        <Field label="What is it?" value={take ?? ''} onChangeText={setTake} placeholder="Old spectacles" autoFocus />
        <Problem text={problem} />
        <Button title="Add it" busy={busy === 'take'} disabled={!take?.trim()} onPress={() => change('take', { take: [...new Set([...e!.take, take!.trim()])] })} />
      </Sheet>
    </Screen>
  );
}
