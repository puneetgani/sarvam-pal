import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face, Picture } from '@/components/Picture';
import { Button, Card, Choices, Empty, Field, Item, OrSay, Problem, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, type Tint } from '@/lib/theme';
import type { Clip } from '@/lib/types';

const tints: Tint[] = ['pink', 'green', 'yellow', 'blue', 'lavender'];
const ideas = ['How did you two meet?', 'What was Diwali like when you were little?', 'What was your first job?', 'Who taught you to cook?'];
type Question = { id: string; to_id: string; text: string };

export default function Stories() {
  const router = useRouter();
  const stories = useData<Clip[]>('/clips?kind=story');
  const questions = useData<Question[]>('/story-questions');
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [ask, setAsk] = useState<{ to: string; text: string } | null>(null);
  const others = people.filter((p) => !p.me);
  const long = (c: Clip) => (c.seconds ? (c.seconds < 90 ? '1 minute' : `${Math.round(c.seconds / 60)} minutes`) : 'told to Pal');
  return (
    <Screen title="Family stories" detail="Told to Pal, kept in their words" right={<Picture name="stories" width={50} />} {...stories} onRefresh={stories.refresh}>
      {!stories.data?.length && <Empty title="No stories yet" detail="Add a question below. Pal asks it on a quiet moment in a call, and keeps the answer if they like." />}
      {stories.data?.map((c, i) => {
        const who = find(c.person_id);
        return <Card key={c.id} tint={who?.color ?? tints[i % tints.length]} label={`${c.title}. ${who?.name}. Open`} onPress={() => router.push({ pathname: '/story/[id]', params: { id: c.id } })}><Item onTint left={who && <Face name={who.name} picture={who.picture} color={who.color} size={52} ring={3} />} title={c.title} detail={[`${who?.me ? 'You' : who?.name}, ${long(c)}`, c.mine && !c.viewers.length ? 'only you can see it' : ''].filter(Boolean).join(', ')} right={<Icon name="play" size={22} />} /></Card>;
      })}
      <Card>
        <T v="strong" style={{ fontSize: 18 }}>Pal can ask next</T>
        {!questions.data?.length && <T soft>No questions waiting.</T>}
        {questions.data?.map((q) => <View key={q.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Icon name="mic" size={20} tone={color.coralDeep} /><T v="said" style={{ flex: 1 }}>{find(q.to_id)?.me ? 'You' : find(q.to_id)?.name}: {q.text}</T></View>)}
        <Button small look="line" title="Add a question" disabled={!others.length} onPress={() => setAsk({ to: others[0].id, text: '' })} style={{ alignSelf: 'flex-start' }} />
      </Card>
      <Button look="line" icon="mic" title="Tell a story yourself" onPress={() => router.push({ pathname: '/record', params: { story: '1' } })} />
      <OrSay>A story is shared only after the person who told it says yes.</OrSay>
      <Sheet title="Ask for a story" open={!!ask} onClose={() => setAsk(null)}>
        {ask && (
          <>
            <Choices label="Who should Pal ask?" options={others.map((p) => [p.id, p.name] as const)} value={ask.to} onChange={(to) => setAsk({ ...ask, to })} />
            <Field label="What would you like to know?" value={ask.text} onChangeText={(text) => setAsk({ ...ask, text })} multiline maxLength={120} placeholder="How did you two meet?" />
            <Choices label="Ideas" options={ideas.map((x) => [x, x] as const)} value={ask.text} onChange={(text) => setAsk({ ...ask, text })} />
            <Problem text={problem} />
            <Button title="Add it" busy={busy === 'ask'} disabled={!ask.text.trim()} onPress={() => run('ask', async () => { questions.replace(await api.post('/story-questions', { person_id: ask.to, question: ask.text.trim() })); setAsk(null); })} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
