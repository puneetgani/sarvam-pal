import { useRouter } from 'expo-router';
import React from 'react';
import { Switch, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Holder, Item, Problem, Rows, s, Screen } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import type { Settings } from '@/lib/types';

export default function ChatPeople() {
  const router = useRouter();
  const family = useFamily();
  const settings = useData<Settings>('/settings');
  const { busy, problem, run } = useAction();
  const flip = (key: 'quiet_nights' | 'pal_helps', on: boolean) => run(key, async () => settings.replace(await api.patch('/settings', { [key]: on })));
  const row = (key: 'quiet_nights' | 'pal_helps', title: string, detail: string, last: boolean) => (
    <View style={[s.listRow, !last && s.ruled]}>
      <Item title={title} detail={detail} right={<Switch accessibilityLabel={title} value={settings.data?.[key] ?? true} disabled={!settings.data || busy === key} trackColor={{ true: color.teal, false: color.off }} ios_backgroundColor={color.off} thumbColor={color.white} onValueChange={(v) => flip(key, v)} />} />
    </View>
  );
  return (
    <Screen title="Who’s in this chat" detail="Everyone gets it their own way" {...family} onRefresh={family.refresh}>
      <Rows items={family.people.map((p) => ({
        key: p.id, title: p.me ? 'You' : p.name, detail: `${p.joined ? (p.me ? 'Read it' : 'Reads it') : p.has_phone ? 'Hears it by phone' : 'Will read it'} in ${languageName(p.language)}`,
        left: <Face name={p.name} picture={p.picture} color={p.color} />, onPress: () => router.push({ pathname: '/family/[id]', params: { id: p.id } }),
      }))} />
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {row('quiet_nights', 'Quiet at night', 'Pal starts no calls from 10 pm to 7 am', false)}
        {row('pal_helps', 'Let Pal help', 'It joins in when it can do something', true)}
      </Card>
      <Problem text={problem} />
      <Rows items={[
        { key: 'find', title: 'Find a message', detail: 'Ask in your own words', left: <Holder icon="chat" fill={tint.blue} />, onPress: () => router.push('/chat-search') },
        { key: 'photos', title: 'Family photos', detail: 'Everything sent in the chat', left: <Holder icon="camera" fill={tint.pink} />, onPress: () => router.push('/album') },
      ]} />
      <Button icon="phone" title="Call everyone" onPress={() => router.push('/family-call')} />
    </Screen>
  );
}
