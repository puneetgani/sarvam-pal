import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { Ask } from '@/components/Ask';
import { Face } from '@/components/Picture';
import { Button, Card, Empty, Heading, Problem, s, Screen, T } from '@/components/ui';
import { useAction, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Message } from '@/lib/types';

export default function ChatSearch() {
  const router = useRouter();
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ answer: string; messages: Message[] } | null>(null);
  const look = (q: string) => run('look', async () => setFound(await api.post('/chat/search', { question: q.slice(0, 120) })));
  return (
    <Screen title="Find a message" detail="Ask in your own words">
      <Ask label="What are you looking for?" value={text} onChange={setText} onDone={look} placeholder="What sweets did Papa want?" />
      <Problem text={problem} />
      {busy === 'look' && <ActivityIndicator color={color.coral} />}
      {found && !busy && (
        <>
          {!!found.answer && <Card tint="yellow"><T v="label" tone={color.coralDeep}>Pal found it</T><T v="lead">{found.answer}</T></Card>}
          {!found.messages.length && <Empty title="Nothing about that" detail="Try other words. Pal looks through the last 400 messages." />}
          {found.messages.length > 0 && (
            <>
              <Heading>{found.answer ? 'Where it came from' : 'These may be it'}</Heading>
              <Card style={{ paddingVertical: 4, gap: 0 }}>
                {found.messages.map((m, i) => {
                  const who = find(m.sender_id);
                  return (
                    <Pressable key={m.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/message/[id]', params: { id: m.id } })} style={[{ flexDirection: 'row', gap: 12, paddingVertical: 12 }, i < found.messages.length - 1 && s.ruled]}>
                      {who && <Face name={who.name} picture={who.picture} color={who.color} size={44} />}
                      <View style={{ flex: 1 }}><T v="small" soft>{who?.me ? 'You' : who?.name ?? 'Pal'}, {new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</T><T v="strong">{m.text}</T>{!!m.translation && <T soft>{m.translation}</T>}</View>
                    </Pressable>
                  );
                })}
              </Card>
              <Button look="line" title="Add something to Shop" onPress={() => router.push('/need/add')} />
            </>
          )}
        </>
      )}
      <T v="small" soft center>Pal searches only this family’s chat.</T>
    </Screen>
  );
}
