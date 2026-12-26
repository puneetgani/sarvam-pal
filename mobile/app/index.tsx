import * as Haptics from 'expo-haptics';
import { type Href, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomBar } from '@/components/BottomBar';
import { Icon } from '@/components/Icon';
import { Badge, Face } from '@/components/Picture';
import { Card, Done, Heading, Holder, Item, Note as Notice, RoundButton, s, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useData, useFamily } from '@/hooks/useData';
import { useStill } from '@/hooks/useStill';
import type { Art } from '@/lib/art';
import { sendWaiting } from '@/lib/later';
import { color, type Tint } from '@/lib/theme';
import type { CalendarEvent, Goal, HealthOverview, News, Note, Person, Update } from '@/lib/types';
import { ago, clock, dayName, daysAway, greeting, isoDay } from '@/lib/when';

const corners = [{ left: 34, top: 14 }, { left: 234, top: 14 }, { left: 34, top: 174 }, { left: 234, top: 174 }];

export default function Home() {
  const router = useRouter();
  const { me, takeNext } = useAuth();
  const insets = useSafeAreaInsets();
  const { people, find, data: family } = useFamily();
  const now = new Date();
  const soon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 14);
  const notes = useData<Note[]>('/notes');
  const updates = useData<Update[]>('/updates');
  const goals = useData<Goal[]>('/goals');
  const events = useData<{ events: CalendarEvent[] }>(`/events?start=${isoDay(now)}&end=${isoDay(soon)}`);
  const health = useData<HealthOverview>('/health');
  const news = useData<News>('/news', 15000);
  const [sentLater, setSentLater] = useState('');
  useEffect(() => { const next = takeNext(); if (next) router.push(next); }, [takeNext, router]);
  // Being back online is noticed here first, because this page is always underneath the others.
  const online = !!news.data && !news.error;
  useEffect(() => {
    if (!online) return;
    sendWaiting().then(({ sent, lost }) => {
      if (sent || lost) setSentLater([sent && `${sent === 1 ? 'Your recording is' : `${sent} recordings are`} in the family chat now.`, lost && 'Pal couldn’t hear any words in one of them.'].filter(Boolean).join(' '));
    });
  }, [online]);
  // In quiet hours only someone being hurt puts a number on the bell.
  const waiting = (news.data?.asks ?? []).filter((x) => !news.data?.quiet || x.kind === 'alarm').length;
  const alarm = news.data?.asks.find((x) => x.kind === 'alarm');

  const note = notes.data?.[0];
  const from = find(note?.person_id);
  // Their message is on the call page too, so it only gets its own card when there is no call to open.
  const fresh = (updates.data ?? []).filter((u) => u.from_id !== note?.person_id && (!u.delivered_at || daysAway(u.created_at) === 0)).slice(0, 2);
  const next = events.data?.events.find((e) => new Date(e.starts_at) > now);
  const first = !!family && people.length === 1 && !goals.data?.length && !note;
  const theirs = health.data?.find((h) => h.person_id !== me?.id && h.due > 0) ?? health.data?.find((h) => h.due > 0);

  return (
    <View style={s.screen}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.content, { paddingTop: insets.top + 6, paddingBottom: 24, gap: 16 }]}>
        <View style={s.row}>
          {me && <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')}><Face name={me.name} picture={me.picture} color={me.color} size={48} /></Pressable>}
          <View style={{ flex: 1 }}>
            <T v="small" soft>{first ? 'Welcome to Pal' : now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long' })}</T>
            <T v="title" style={{ fontSize: 22, lineHeight: 29 }} accessibilityRole="header">{me ? `${first ? 'Hello' : greeting()}, ${me.name}` : greeting()}</T>
          </View>
          <RoundButton icon="book" label="What Pal remembers" onPress={() => router.push('/memory')} />
          <View>
            <RoundButton icon="bell" label={waiting ? `What’s new, ${waiting} waiting for you` : 'What’s new'} onPress={() => router.push('/news')} />
            {waiting > 0 && <View pointerEvents="none" style={h.dot}><T v="tiny" tone={color.white} allowFontScaling={false}>{waiting}</T></View>}
          </View>
        </View>

        {alarm && (
          <Card style={{ backgroundColor: color.alarm }} label={`${alarm.title}. ${alarm.detail}`} onPress={() => router.push({ pathname: '/urgent/[id]', params: { id: alarm.ref } })}>
            <Item big left={<Holder icon="phone" fill={color.coralDeep} tone={color.white} />} title={alarm.title} detail={alarm.detail} right={<Icon name="next" size={20} />} />
          </Card>
        )}
        {!!sentLater && <Done title={sentLater} />}
        <Talk first={first} people={people.filter((p) => !p.me).slice(0, 4)} />

        {note && from && (
          <Card style={h.slim} onPress={() => router.push({ pathname: '/call/[id]', params: { id: note.id } })}>
            <Item left={<Face name={from.name} picture={from.picture} color={from.color} size={46} />} title={`Pal spoke to ${from.name}${daysAway(note.started_at) === 0 ? ` at ${clock(note.started_at)}` : `, ${ago(note.started_at).toLowerCase()}`}`} detail={note.summary} right={<Icon name="next" size={20} />} />
          </Card>
        )}
        {fresh.map((u) => (
          <Card key={u.id} style={h.slim}><Item left={<Face name={u.from_name} color={u.from_color} size={46} />} title={`A message from ${u.from_name}`} detail={u.text} /></Card>
        ))}

        {first ? (
          <>
            <Heading>Three things to start</Heading>
            <Notice tint="pink" icon="family" title="Add your parents" detail="Pal asks them first" onPress={() => router.push('/family/invite')} />
            <Notice tint="lavender" art="goals" title="Set one small goal" detail="A daily walk is a good first one" onPress={() => router.push('/goal/new')} />
            <Notice tint="yellow" icon="lock" title="Choose what Pal may share" detail="Nothing is shared yet" onPress={() => router.push('/sharing')} />
          </>
        ) : <View style={{ flexDirection: 'row', gap: 10 }}>
          <Tile href="/goals" tint="lavender" picture="goals" title="Goals" detail={goals.data?.length ? `${goals.data.length} with family` : 'Set one'} />
          <Tile href="/calendar" tint="blue" picture="calendar" title="Calendar" detail={next ? `${find(next.person_id)?.name ?? 'Everyone'}, ${dayName(next.starts_at)}` : 'Add a plan'} />
          <Tile href="/health" tint="yellow" picture="health" title="Health" detail={theirs ? `${theirs.person_id === me?.id ? 'You' : find(theirs.person_id)?.name}: ${theirs.taken} of ${theirs.due}` : 'Medicines'} />
        </View>}
      </ScrollView>
      <BottomBar />
    </View>
  );
}

function Talk({ people, first }: { people: Person[]; first: boolean }) {
  const router = useRouter();
  const still = useStill();
  const [ring] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) { ring.setValue(1); return; }
    const beat = (to: number) => Animated.timing(ring, { toValue: to, duration: 1800, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([beat(1.05), beat(1)]));
    loop.start();
    return () => loop.stop();
  }, [ring, still]);
  const talk = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    router.push('/talk');
  };
  return (
    <View style={h.hero}>
      <View style={{ width: 320, height: 240 }}>
        <Animated.View style={[h.ring, { transform: [{ scale: ring }] }]} />
        <Pressable accessibilityRole="button" accessibilityLabel="Tap and talk to Pal" onPress={talk} style={({ pressed }) => [h.mic, pressed && { transform: [{ scale: 0.95 }] }]}>
          <Icon name="mic" size={78} tone={color.white} width={1.8} />
        </Pressable>
        {people.map((p, i) => <View key={p.id} pointerEvents="none" style={[StyleSheet.absoluteFill, corners[i], { right: undefined, bottom: undefined }]}><Face name={p.name} picture={p.picture} color={p.color} size={52} ring={3} /></View>)}
      </View>
      <T v="big" center style={{ marginTop: 6 }}>{first ? 'Say hello to Pal' : 'Tap and talk to Pal'}</T>
      <T v="small" soft center style={{ fontSize: 16 }}>{first ? 'Try “Pal, what can you do?”' : 'In any language you like'}</T>
    </View>
  );
}

function Tile({ href, tint: t, picture, title, detail }: { href: Href; tint: Tint; picture: Art; title: string; detail: string }) {
  const router = useRouter();
  return (
    <Card tint={t} label={`${title}. ${detail}`} onPress={() => router.push(href)} style={{ flex: 1, borderRadius: 20, padding: 12, gap: 8 }}>
      <Badge name={picture} size={50} />
      <View>
        <T v="strong">{title}</T>
        <T v="tiny" tone={color.softOnTint} style={{ fontFamily: 'Urbanist-Medium' }}>{detail}</T>
      </View>
    </Card>
  );
}

const h = StyleSheet.create({
  dot: { position: 'absolute', right: -3, top: -3, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: color.coralDeep, alignItems: 'center', justifyContent: 'center' },
  slim: { borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  hero: { backgroundColor: color.blush, borderRadius: 28, paddingVertical: 24, alignItems: 'center', overflow: 'hidden' },
  ring: { position: 'absolute', left: 47, top: 7, width: 226, height: 226, borderRadius: 113, backgroundColor: color.halo },
  mic: {
    position: 'absolute', left: 75, top: 35, width: 170, height: 170, borderRadius: 85, backgroundColor: color.coral, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#96322C', shadowOpacity: 0.28, shadowRadius: 12, shadowOffset: { width: 0, height: 10 }, elevation: 8,
  },
});
