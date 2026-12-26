import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Field, Heading, Holder, Pick, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint, type Tint } from '@/lib/theme';
import type { Free } from '@/lib/types';
import { clockOf, dayName, isoDay, longDay } from '@/lib/when';
import { both } from '@/lib/words';

const tints: Tint[] = ['green', 'lavender', 'yellow', 'blue', 'pink'];
const hour = (h: number) => clockOf(`${String(h).padStart(2, '0')}:00`);

/** Free or not, from the family calendar. Never what someone is busy with. */
export default function FreeTime() {
  const params = useLocalSearchParams<{ title?: string }>();
  const router = useRouter();
  const [today] = useState(() => new Date());
  const days = Array.from({ length: 7 }, (_, i) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)));
  const [day, setDay] = useState(days[(7 - today.getDay()) % 7]);
  const [title, setTitle] = useState(params.title || 'Family call');
  const [pick, setPick] = useState<number | null>(null);
  const free = useData<Free>(`/free?day=${day}`);
  const { find, people } = useFamily();
  const { busy, problem, run } = useAction();
  const x = free.data;
  const chosen = x?.good.some((g) => g.hour === pick) ? pick : x?.good[0]?.hour ?? null;
  const others = people.filter((p) => !p.me);
  const save = () => run('save', async () => {
    const at = new Date(`${day}T00:00:00`);
    at.setHours(chosen!);
    await api.post('/events', { title: title.trim(), starts_at: at.toISOString(), person_id: null, place: '', kind: 'event', remind: 'day' });
    if (others.length) await api.post('/messages', { to: others.map((p) => p.id), text: `${title.trim()}: ${longDay(day)} at ${hour(chosen!)}. Does that work for you?` });
    router.dismissTo('/calendar');
  });
  return (
    <Screen title="When is everyone free?" detail={`${title.trim() || 'Something together'}, ${longDay(day)}`} {...free} loading={free.loading && !x} onRefresh={free.refresh}>
      <Field label="What’s it for?" value={title} onChangeText={setTitle} maxLength={120} />
      <Choices options={days.map((d) => [d, dayName(`${d}T12:00:00`)] as const)} value={day} onChange={(d) => { setDay(d); setPick(null); }} />
      {x && (
        <>
          <Card>
            <View style={{ flexDirection: 'row', gap: 5 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><View style={{ width: 42 }} />{x.hours.map((h) => <T key={h} v="tiny" soft center style={{ flex: 1 }} maxFontSizeMultiplier={1.1}>{hour(h)}</T>)}</View>
            {x.people.map((p) => {
              const who = find(p.person_id);
              const at = x.hours.filter((_, i) => p.free[i]).map(hour);
              return who && (
                <View key={p.person_id} accessible accessibilityLabel={`${who.me ? 'You' : who.name}: ${at.length ? `free at ${both(at)}` : 'not free'}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 42 }}><Face name={who.name} picture={who.picture} color={who.color} size={36} /></View>
                  {p.free.map((f, i) => <View key={i} style={{ flex: 1, height: 30, borderRadius: 9, backgroundColor: f ? color.teal : color.rule }} />)}
                </View>
              );
            })}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}><View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: color.teal }} /><T v="tiny" soft>Free, by the calendar</T></View>
          </Card>
          {x.good.length ? <Heading>{x.good.length === 1 ? 'One time works for everyone' : `${x.good.length} times work for everyone`}</Heading> : <Empty title="No time suits everyone" detail="Try another day." />}
          {x.good.map((g, i) => <Pick key={g.hour} on={g.hour === chosen} left={<Holder icon="clock" fill={tint[tints[i % 5]]} />} title={hour(g.hour)} detail={g.why || 'Nothing planned near it'} onPress={() => setPick(g.hour)} />)}
          <Problem text={problem} />
          <Button title="Pick this time" busy={busy === 'save'} disabled={chosen === null || !title.trim()} onPress={save} />
          {others.length > 0 && <T v="small" soft center>It goes on the calendar, and Pal asks {both(others.map((p) => p.name))} if it works.</T>}
        </>
      )}
    </Screen>
  );
}
