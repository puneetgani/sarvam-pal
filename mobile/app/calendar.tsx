import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Face } from '@/components/Picture';
import { Button, Card, Empty, Holder, Item, OrSay, RoundButton, Rows, s, Screen, T } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { color, deep } from '@/lib/theme';
import type { CalendarEvent, Need, Trip } from '@/lib/types';
import { clock, isoDay, shortDay, weekOf } from '@/lib/when';
import { eventArt } from '@/lib/words';

type Week = { events: CalendarEvent[]; clashes: { a: string; b: string }[] };

export default function Calendar() {
  const [day, setDay] = useState(() => new Date());
  const week = useMemo(() => weekOf(day), [day]);
  const after = new Date(week[6].getFullYear(), week[6].getMonth(), week[6].getDate() + 1);
  const data = useData<Week>(`/events?start=${isoDay(week[0])}&end=${isoDay(after)}`);
  const needs = useData<Need[]>('/needs');
  const { find, me } = useFamily();
  const router = useRouter();
  const trips = useData<Trip[]>('/trips');
  const [fine, setFine] = useState<string[]>([]);
  const events = data.data?.events ?? [];
  const today = isoDay(new Date());
  const on = (iso: string) => events.filter((e) => isoDay(new Date(e.starts_at)) === iso);
  const move = (days: number) => setDay(new Date(day.getFullYear(), day.getMonth(), day.getDate() + days));

  // A ride for someone else's visit goes on the family list, where anyone can take it.
  const ride = (e: CalendarEvent) => `Ride to ${e.title.toLowerCase()}, ${shortDay(e.starts_at)}`;
  const asksRide = (e: CalendarEvent) => e.kind === 'visit' && !!e.person_id && e.person_id !== me?.id && !e.ride_by && new Date(e.starts_at) > new Date() && !fine.includes(e.id) && !!needs.data && !needs.data.some((n) => n.item === ride(e));

  return (
    <Screen title={week[0].toLocaleDateString('en-IN', { month: 'long', year: week[0].getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })} detail="One calendar for everyone"
      right={<><RoundButton icon="month" label="The whole month" onPress={() => router.push('/month')} /><RoundButton icon="plus" label="Add an event" onPress={() => router.push('/event/add')} /></>} {...data} loading={false} onRefresh={data.refresh}>
      <Card style={{ paddingHorizontal: 10, paddingTop: 14, paddingBottom: 8, gap: 4 }}>
        <View style={{ flexDirection: 'row' }}>
          {week.map((d) => {
            const iso = isoDay(d);
            const plans = on(iso);
            const now = iso === today;
            return (
              <View key={iso} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${shortDay(iso)}${now ? ', today' : ''}${plans.length ? `, ${plans.length} planned` : ''}`}>
                <T v="tiny" soft>{d.toLocaleDateString('en-IN', { weekday: 'narrow' })}</T>
                <View style={[c.day, now && { backgroundColor: color.coral }]}><T v="h2" tone={now ? color.white : color.ink} maxFontSizeMultiplier={1.2}>{d.getDate()}</T></View>
                <View style={{ flexDirection: 'row', gap: 3, height: 7 }}>{plans.slice(0, 3).map((e) => <View key={e.id} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: deep[find(e.person_id)?.color ?? 'yellow'] }} />)}</View>
              </View>
            );
          })}
        </View>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <RoundButton icon="back" label="Week before" onPress={() => move(-7)} />
          {!week.some((d) => isoDay(d) === today) && <Pressable accessibilityRole="button" onPress={() => setDay(new Date())} style={{ padding: 10 }}><T v="label">Back to this week</T></Pressable>}
          <RoundButton icon="next" label="Week after" onPress={() => move(7)} />
        </View>
      </Card>
      {data.data && !events.length && <Empty title="Nothing this week" detail="Add a plan with the plus, or tell Pal about it." />}
      {week.map((d) => {
        const iso = isoDay(d);
        const plans = on(iso);
        if (!plans.length) return null;
        const clash = data.data?.clashes.filter((x) => plans.some((e) => e.id === x.a)) ?? [];
        return (
          <View key={iso} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ width: 38, alignItems: 'center' }}>
              <T v="tiny" soft maxFontSizeMultiplier={1.2}>{d.toLocaleDateString('en-IN', { weekday: 'short' })}</T>
              <T v="title" style={{ fontSize: 24 }} maxFontSizeMultiplier={1.2}>{d.getDate()}</T>
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              {plans.map((e) => {
                const who = find(e.person_id);
                const title = who?.me ? `You: ${e.title}` : who && !e.title.includes(who.name) ? `${who.name}: ${e.title}` : e.title;
                return (
                  <React.Fragment key={e.id}>
                    <Card tint={who?.color ?? 'yellow'} style={c.plan} label={title} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id } })}>
                      <Item onTint left={who ? <Face name={who.name} picture={who.picture} color={who.color} size={42} ring={2.5} /> : <Badge name={eventArt(e.title)} size={42} />} title={title}
                        detail={[clock(e.starts_at), e.place, e.note, who ? '' : 'everyone'].filter(Boolean).join(', ')} />
                    </Card>
                    {asksRide(e) && who && (
                      <Card style={c.plan}>
                        <Item left={<Badge name="car" size={42} fill="#F9E89C" />} title={`Does ${who.name} have a ride?`} detail="No one is arranging one yet." />
                        <View style={[s.wrap]}>
                          <Button small title="Sort it out" onPress={() => router.push({ pathname: '/ride/[id]', params: { id: e.id } })} />
                          <Button small look="line" title="All set" onPress={() => setFine([...fine, e.id])} />
                        </View>
                      </Card>
                    )}
                  </React.Fragment>
                );
              })}
              {clash.map((x) => {
                const [a, b] = [events.find((e) => e.id === x.a), events.find((e) => e.id === x.b)];
                return a && b ? <Card key={x.a + x.b} style={c.plan} label="These are close together. Choose what to do" onPress={() => router.push({ pathname: '/clash', params: { a: x.a, b: x.b } })}><Item left={<Badge name="calendar" size={42} fill="#FBD3DC" />} title="These are close together" detail={`${a.title} at ${clock(a.starts_at)} and ${b.title} at ${clock(b.starts_at)}`} /></Card> : null;
              })}
            </View>
          </View>
        );
      })}
      <Rows items={[
        ...(trips.data ?? []).slice(0, 2).map((t) => ({ key: t.id, title: find(t.person_id)?.me ? 'Your trip home' : `${find(t.person_id)?.name}’s trip home`, detail: `${t.place}, ${shortDay(t.goes)} to ${shortDay(t.comes)}`, left: <Holder art="house" fill="#C6E0FA" />, onPress: () => router.push({ pathname: '/trip', params: { id: t.id } }) })),
        ...(trips.data && !trips.data.some((t) => find(t.person_id)?.me) ? [{ key: 'trip', title: 'Going home soon?', detail: 'Plan the days, trains and what to bring', left: <Holder art="house" fill="#C6E0FA" />, onPress: () => router.push('/trip') }] : []),
      ]} />
      <OrSay>Or say “Pal, what is on this week?”</OrSay>
    </Screen>
  );
}

const c = StyleSheet.create({
  day: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F3F3F6', alignItems: 'center', justifyContent: 'center' },
  plan: { borderRadius: 18, paddingVertical: 11, paddingHorizontal: 14, gap: 10 },
});
