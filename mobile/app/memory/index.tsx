import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Card, Empty, Item, Problem, RoundButton, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Memory } from '@/lib/types';
import { shortDay } from '@/lib/when';

export default function MemoryScreen() {
  const memories = useData<Memory[]>('/memories');
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const router = useRouter();
  const [forgot, setForgot] = useState(false);

  const forget = (m: Memory) => Alert.alert('Forget this?', `“${m.text}” is deleted for good.`, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Forget', style: 'destructive', onPress: () => run(m.id, async () => { memories.replace(await api.delete(`/memories/${m.id}`)); setForgot(true); }) },
  ]);

  return (
    <Screen title="What Pal remembers" detail="See it, correct it or delete it" right={<RoundButton icon="plus" label="Remember something" onPress={() => router.push('/memory/add')} />} {...memories} onRefresh={memories.refresh}>
      <Problem text={problem} />
      {forgot && <T v="label" accessibilityLiveRegion="polite">Forgotten. Pal won’t use it again.</T>}
      {!memories.data?.length && <Empty title="Nothing yet" detail="Talk to Pal. What matters to you shows up here." />}
      {memories.data?.map((m) => {
        const who = find(m.owner_id);
        return (
          <Card key={m.id} tint={m.private ? 'lavender' : undefined} style={{ paddingVertical: 14, gap: 10 }}>
            <Item onTint title={m.text} detail={m.private ? 'Private to you. Pal won’t mention it.' : `${m.mine ? 'You' : m.owner_name} told Pal, ${shortDay(m.created_at)}`}
              left={m.private
                ? <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="lock" /></View>
                : <Face name={who?.name ?? m.owner_name} picture={who?.picture} color={who?.color} size={48} />} />
            {m.mine && (
              <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 60 }}>
                <Button small look={m.private ? 'white' : 'line'} title="Correct" label={`Correct: ${m.text}`} onPress={() => { setForgot(false); router.push({ pathname: '/memory/[id]', params: { id: m.id } }); }} />
                <Button small look={m.private ? 'white' : 'line'} tone={color.coralDeep} title="Forget" label={`Forget: ${m.text}`} busy={busy === m.id} onPress={() => forget(m)} />
              </View>
            )}
          </Card>
        );
      })}
      <Button look="line" icon="book" title="Hear family stories" onPress={() => router.push('/stories')} />
    </Screen>
  );
}
