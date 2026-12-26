import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Item, Note, OrSay, Problem, s, Screen } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Topic } from '@/lib/types';

const topics: [Topic, string][] = [['calls', 'My calls'], ['goals', 'Goals'], ['health', 'Health'], ['memories', 'Memories'], ['number', 'My number'], ['urgent', 'If I’m hurt']];
type Shares = Record<Topic, string[]>;

export default function ShareWho() {
  const router = useRouter();
  const shares = useData<Shares>('/shares');
  const { people } = useFamily();
  const { busy, problem, run } = useAction();
  const [draft, setDraft] = useState<Shares | null>(null);
  const now = draft ?? shares.data;
  const others = people.filter((p) => !p.me);
  const flip = (t: Topic, id: string) => now && setDraft({ ...now, [t]: now[t].includes(id) ? now[t].filter((x) => x !== id) : [...now[t], id] });
  const save = () => run('save', async () => {
    if (!draft || !shares.data) return;
    for (const [t] of topics) {
      for (const p of others) {
        const on = draft[t].includes(p.id);
        if (on !== shares.data[t].includes(p.id)) await api.put('/shares', { topic: t, viewer_id: p.id, on });
      }
    }
    router.back();
  });
  return (
    <Screen title="Person by person" detail="What each of them may hear about you" {...shares} onRefresh={shares.refresh}>
      {!others.length && <Empty title="No one else is here yet" detail="Invite someone first, under Family." />}
      {now && others.length > 0 && (
        <Card style={{ paddingVertical: 4, gap: 0 }}>
          {others.map((p, i) => (
            <View key={p.id} style={[{ paddingVertical: 14, gap: 12 }, i < others.length - 1 && s.ruled]}>
              <Item left={<Face name={p.name} picture={p.picture} color={p.color} size={42} />} title={p.name} />
              <Choices options={topics} value={topics.map(([t]) => t).filter((t) => now[t].includes(p.id))} onChange={(t) => flip(t, p.id)} />
            </View>
          ))}
        </Card>
      )}
      <Note tint="lavender" icon="lock" title="New people start with nothing" detail="You choose what they hear once they join." />
      <Problem text={problem} />
      <Button title="Save" busy={busy === 'save'} disabled={!draft} onPress={save} />
      <OrSay>Until you save, nothing changes.</OrSay>
    </Screen>
  );
}
