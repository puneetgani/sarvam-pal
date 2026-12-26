import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Holder, Item, Problem, Rows, Screen, Sheet, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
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
  const { busy, problem, run } = useAction();
  const [news, setNews] = useState(false);
  const x = settings.data;
  const topics = Object.values(shares.data ?? {});
  const mine = memories.data?.filter((m) => m.mine).length;
  return (
    <Screen title="Settings" {...settings} onRefresh={settings.refresh}>
      {me && <Card><Item big left={<Face name={me.name} picture={me.picture} color={me.color} size={60} />} title={me.name} detail={me.place || x?.family} right={<Button small look="line" title="Edit" label="Edit your details" onPress={() => router.push('/edit-me')} />} /></Card>}
      {x && (
        <Rows items={[
          { key: 'language', title: 'Your language', detail: languageName(me?.language ?? ''), left: <Holder icon="globe" fill={tint.blue} />, onPress: () => router.push('/edit-me') },
          { key: 'news', title: 'What Pal tells you about', detail: x.news === 'all' ? 'Everything new' : 'Only what needs you', left: <Holder icon="bell" fill={tint.yellow} />, onPress: () => setNews(true) },
          { key: 'ask', title: 'Asking before it spends', detail: 'Always asks', left: <Holder art="wallet" fill={tint.green} />, onPress: () => router.push('/ask-first') },
          { key: 'zepto', title: 'Zepto', detail: zepto.data ? (zepto.data.linked ? 'Signed in' : 'Not signed in') : undefined, left: <Holder icon="bag" fill={tint.lavender} />, onPress: () => router.push('/zepto') },
          { key: 'share', title: 'What Pal may share', detail: shares.data ? `${topics.filter((t) => t.length).length} of ${topics.length} things` : undefined, left: <Holder icon="lock" fill={tint.lavender} />, onPress: () => router.push('/sharing') },
          { key: 'memory', title: 'What Pal remembers', detail: mine === undefined ? undefined : mine === 1 ? '1 thing about you' : `${mine} things about you`, left: <Holder icon="book" fill={tint.pink} />, onPress: () => router.push('/memory') },
          { key: 'calls', title: 'Past calls', left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push('/past-calls') },
          { key: 'data', title: 'Your data', detail: 'Download or delete it', left: <Holder icon="scan" fill={color.rule} />, onPress: () => router.push('/your-data') },
        ]} />
      )}
      <Button look="line" title="Help" onPress={() => router.push('/help')} />
      <Sheet title="What Pal tells you about" open={news} onClose={() => setNews(false)}>
        {x && <Choices options={[['needs', 'Only what needs you'], ['all', 'Everything new']]} value={x.news} onChange={(v) => run('news', async () => settings.replace(await api.patch('/settings', { news: v })))} />}
        <T soft>{x?.news === 'all' ? 'You also see messages, photos and calls people share with you.' : 'You see only the things waiting for a yes or no from you.'}</T>
        <Problem text={problem} />
        <Button title="Done" busy={busy === 'news'} onPress={() => setNews(false)} />
      </Sheet>
    </Screen>
  );
}
