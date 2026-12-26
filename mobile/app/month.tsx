import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Card, Choices, Empty, Heading, Holder, Note, RoundButton, Rows, Screen, T } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { color, deep, tint } from '@/lib/theme';
import type { CalendarEvent } from '@/lib/types';
import { clock, isoDay, longDay, monthName, shortDay, weekOf } from '@/lib/when';
import { eventArt } from '@/lib/words';

export default function Month() {
  const router = useRouter();
  const [first, setFirst] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [who, setWho] = useState('');
  const [day, setDay] = useState('');
  const end = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const data = useData<{ events: CalendarEvent[]; clashes: { a: string; b: string }[] }>(`/events?start=${isoDay(first)}&end=${isoDay(end)}`);
  const { people, find } = useFamily();
  const today = isoDay(new Date());
  const events = (data.data?.events ?? []).filter((e) => !who || !e.person_id || e.person_id === who);
  const on = (iso: string) => events.filter((e) => isoDay(new Date(e.starts_at)) === iso);
  const weeks: Date[][] = [];
  for (let d = weekOf(first)[0]; d < end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)) weeks.push(weekOf(d));
  const move = (n: number) => { setDay(''); setFirst(new Date(first.getFullYear(), first.getMonth() + n, 1)); };
  const list = day ? on(day) : events.filter((e) => end < new Date() || new Date(e.starts_at) > new Date());
  const names = new Map(events.map((e) => [e.id, e.title]));
  const detail = (e: CalendarEvent) => {
    const c = data.data?.clashes.find((x) => x.a === e.id || x.b === e.id);
    return [day ? '' : shortDay(e.starts_at), clock(e.starts_at), c ? `close to ${names.get(c.a === e.id ? c.b : c.a) ?? 'something else'}` : ''].filter(Boolean).join(', ');
  };
  return (
    <Screen title={monthName(first)} right={<><RoundButton icon="back" label="Month before" onPress={() => move(-1)} /><RoundButton icon="next" label="Month after" onPress={() => move(1)} /></>} {...data} loading={false} onRefresh={data.refresh}>
      <Card style={{ paddingHorizontal: 8, gap: 4 }}>
        <View style={{ flexDirection: 'row' }}>{weekOf(first).map((d) => <T key={d.getDay()} v="tiny" soft center style={{ flex: 1 }}>{d.toLocaleDateString('en-IN', { weekday: 'narrow' })}</T>)}</View>
        {weeks.map((w) => (
          <View key={isoDay(w[0])} style={{ flexDirection: 'row' }}>
            {w.map((d) => {
              const iso = isoDay(d);
              const plans = on(iso);
              if (d.getMonth() !== first.getMonth()) return <View key={iso} style={{ flex: 1 }} />;
              const fill = iso === today ? color.coral : iso === day ? color.teal : 'transparent';
              return (
                <Pressable key={iso} accessibilityRole="button" accessibilityState={{ selected: iso === day }} accessibilityLabel={`${longDay(iso)}${plans.length ? `, ${plans.length} planned` : ''}`} onPress={() => setDay(day === iso ? '' : iso)} style={{ flex: 1, alignItems: 'center', gap: 3, minHeight: 50 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: fill, borderWidth: iso === day && iso === today ? 3 : 0, borderColor: color.teal, alignItems: 'center', justifyContent: 'center' }}><T v={plans.length ? 'strong' : 'body'} tone={fill === 'transparent' ? color.ink : color.white} maxFontSizeMultiplier={1.2}>{d.getDate()}</T></View>
                  <View style={{ flexDirection: 'row', gap: 3, height: 7 }}>{plans.slice(0, 3).map((e) => <View key={e.id} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: deep[find(e.person_id)?.color ?? 'yellow'] }} />)}</View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>
      <Choices options={[['', 'Everyone'], ...people.map((p) => [p.id, p.me ? 'You' : p.name] as const)]} value={who} onChange={setWho} />
      <Note tint="lavender" art="cake" title="Days to remember" detail="Birthdays, anniversaries and festivals" onPress={() => router.push('/days')} />
      <Heading>{day ? longDay(day) : end < new Date() ? 'That month' : 'Coming up'}</Heading>
      {!list.length && <Empty title="Nothing planned" detail="Add something with the plus on the calendar." />}
      {list.length > 0 && <Rows items={list.map((e) => { const p = find(e.person_id); return { key: e.id, title: e.title, detail: detail(e), left: p ? <Face name={p.name} picture={p.picture} color={p.color} size={46} /> : <Holder art={eventArt(e.title)} fill={tint.yellow} size={46} />, onPress: () => router.push({ pathname: '/event/[id]', params: { id: e.id } }) }; })} />}
    </Screen>
  );
}
