import { useRouter } from 'expo-router';
import React from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Holder, Item, Note, Rows, Screen } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useData } from '@/hooks/useData';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import type { Memory, Settings, Topic, Zepto } from '@/lib/types';

export default function SettingsScreen() {
  const router = useRouter();
  const { me } = useAuth();
  const settings = useData<Settings>('/settings');
  const shares = useData<Record<Topic, string[]>>('/shares');
  const zepto = useData<Zepto>('/zepto');
  const memories = useData<Memory[]>('/memories');
  const x = settings.data;
  const topics = Object.values(shares.data ?? {});
  const mine = memories.data?.filter((m) => m.mine).length;
  return (
    <Screen title="Settings" {...settings} onRefresh={settings.refresh}>
      {me && <Card><Item big left={<Face name={me.name} picture={me.picture} color={me.color} size={60} />} title={me.name} detail={me.place || x?.family} right={<Button small look="line" title="Edit" label="Edit your details" onPress={() => router.push('/edit-me')} />} /></Card>}
      {x && x.break_until > new Date().toISOString().slice(0, 10) && <Note tint="yellow" icon="clock" title="You’re taking a break" detail="Your family hears nothing about you for now" onPress={() => router.push('/leave')} />}
      {x && (
        <Rows items={[
          { key: 'language', title: 'Your language', detail: languageName(me?.language ?? ''), left: <Holder icon="globe" fill={tint.blue} />, onPress: () => router.push('/edit-me') },
          { key: 'news', title: 'What Pal tells you about', detail: 'And when it stays quiet', left: <Holder icon="bell" fill={tint.yellow} />, onPress: () => router.push('/notify') },
          { key: 'easier', title: 'Easier to hear and read', detail: 'Text size, voice and captions', left: <Holder icon="hear" fill={tint.peach} />, onPress: () => router.push('/easier') },
          { key: 'help', title: 'If you need help', detail: 'Who hears, and in what order', left: <Holder icon="family" fill={color.alarm} />, onPress: () => router.push({ pathname: '/family/trust/[id]', params: { id: me?.id ?? '' } }) },
          { key: 'ask', title: 'Asking before it spends', detail: 'Always asks', left: <Holder art="wallet" fill={tint.green} />, onPress: () => router.push('/ask-first') },
          { key: 'zepto', title: 'Zepto', detail: zepto.data ? (zepto.data.linked ? 'Signed in' : 'Not signed in') : undefined, left: <Holder icon="bag" fill={tint.lavender} />, onPress: () => router.push('/zepto') },
          { key: 'share', title: 'What Pal may share', detail: shares.data ? `${topics.filter((t) => t.length).length} of ${topics.length} things` : undefined, left: <Holder icon="lock" fill={tint.lavender} />, onPress: () => router.push('/sharing') },
          { key: 'memory', title: 'What Pal remembers', detail: mine === undefined ? undefined : mine === 1 ? '1 thing about you' : `${mine} things about you`, left: <Holder icon="book" fill={tint.pink} />, onPress: () => router.push('/memory') },
          { key: 'calls', title: 'Past calls', left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push('/past-calls') },
          { key: 'data', title: 'Your data', detail: 'Download or delete it', left: <Holder icon="scan" fill={color.rule} />, onPress: () => router.push('/your-data') },
        ]} />
      )}
      <Button look="line" title="Help" onPress={() => router.push('/help')} />
    </Screen>
  );
}
