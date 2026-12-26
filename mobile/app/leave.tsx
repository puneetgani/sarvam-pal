import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Picture } from '@/components/Picture';
import { Button, Card, Holder, Pair, Problem, Rows, Screen, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Settings } from '@/lib/types';
import { longDay } from '@/lib/when';
import { both } from '@/lib/words';

export default function LeaveFamily() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { people, me } = useFamily();
  const settings = useData<Settings>('/settings');
  const { busy, problem, run } = useAction();
  const [sure, setSure] = useState(false);
  const [left, setLeft] = useState<{ until: string; code: string } | null>(null);
  const resting = !!settings.data?.break_until && settings.data.break_until > new Date().toISOString().slice(0, 10);
  const phones = people.filter((p) => !p.me && !p.joined && p.has_phone).map((p) => p.name);
  const next = people.find((p) => !p.me && p.joined);
  if (left) {
    return (
      <Screen bar={false} title="You’ve left">
        <T v="lead">Your family no longer hears about you. Everything Pal knows about you is deleted on {longDay(left.until)}.</T>
        <Card tint="yellow"><T v="label" soft>If you change your mind before then</T><T v="big" selectable accessibilityLabel={`Code ${[...left.code].join(' ')}`} style={{ letterSpacing: 2 }}>{left.code}</T><T v="small" tone={color.softOnTint}>Type this under “I was invited”. Write it down now: you won’t see it again.</T></Card>
        <Button title="I’ve written it down" onPress={signOut} />
      </Screen>
    );
  }
  return (
    <Screen title={resting ? 'You’re taking a break' : 'Leave this family?'} detail={resting ? `Until ${longDay(settings.data!.break_until)}` : 'Here’s what happens'} {...settings} onRefresh={settings.refresh}>
      <View style={{ alignItems: 'center' }}><Picture name="together" width={280} height={179} /></View>
      <Rows items={[
        { key: 'stop', title: 'They stop hearing about you', detail: 'From the moment you leave', left: <Holder icon="lock" fill={tint.lavender} /> },
        ...(phones.length ? [{ key: 'calls', title: `Pal can still call ${both(phones)}`, detail: next ? `${next.name} can look after the calls` : 'But nobody else here can manage the calls', left: <Holder icon="phone" fill={tint.green} /> }] : []),
        { key: 'know', title: 'What Pal knows about you', detail: 'It’s deleted after 30 days', left: <Holder icon="book" fill={tint.pink} /> },
      ]} />
      <Problem text={problem} />
      {sure ? (
        <Card style={{ backgroundColor: color.alarm }}>
          <T v="h2">Leave the family{me ? `, ${me.name}` : ''}?</T>
          <T>You’ll be signed out. You get a code to come back within 30 days.</T>
          <Pair><Button small title="Yes, leave" busy={busy === 'leave'} style={{ backgroundColor: color.coralDeep }} onPress={() => run('leave', async () => setLeft(await api.post('/me/leave')))} /><Button small look="white" title="Stay" onPress={() => setSure(false)} /></Pair>
        </Card>
      ) : (
        <>
          <Button title="Stay" onPress={() => router.back()} />
          {resting ? <Button look="line" title="End my break now" busy={busy === 'break'} onPress={() => run('break', async () => { await api.delete('/me/break'); await settings.load(); })} />
            : <Button look="line" title="Take a break for a week" busy={busy === 'break'} onPress={() => run('break', async () => { await api.post('/me/break'); await settings.load(); })} />}
          <Button look="line" tone={color.coralDeep} title="Leave the family" onPress={() => setSure(true)} />
          <T v="small" soft center>On a break, Pal shares nothing about you, doesn’t ring you, and tells you only if someone is hurt.</T>
        </>
      )}
    </Screen>
  );
}
