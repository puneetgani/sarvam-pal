import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face, Picture } from '@/components/Picture';
import { Button, Choices, Done, Field, Problem, Screen } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api } from '@/lib/api';
import type { GoalDetail } from '@/lib/types';

const count = ['', 'One day', 'Two days', 'Three days', 'Four days', 'Five days', 'Six days', 'Seven days'];

export default function Cheer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const goal = useData<GoalDetail>(`/goals/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const g = goal.data;
  const who = find(g?.person_id);
  const name = who?.name ?? '';
  const mum = who?.picture === 'mummie' || /^(mummie|mummy|mum|mom|amma|maa?|aai)$/i.test(name);
  const n = g?.streak ?? 0;
  const picks = [`Well done, ${name}!`, 'So proud of you', ...(n > 1 ? [`${count[n] ?? `${n} days`}, wow!`] : [])];
  const speak = () => run('say', async () => { if (!rec.recording) { await rec.start(); return; } setText((await wordsIn(await rec.stop())).text); });
  const send = () => run('send', async () => { await api.post('/messages', { to: [g!.person_id], text: text.trim(), kind: 'cheer', goal_id: id }); setSent(true); });
  return (
    <Screen title={`Cheer ${name} on`} detail={who?.joined ? 'It shows in their app, and Pal says it too' : 'Pal says it on their next call'} {...goal} onRefresh={goal.refresh}>
      <View style={{ alignItems: 'center' }}>{mum ? <Picture name="celebrate" width={330} height={226} /> : who && <Face name={name} picture={who.picture} color={who.color} size={150} ring={6} />}</View>
      {sent ? <><Done title="On its way" detail={`Pal gives it to ${name} the next time they talk.`} /><Button title="Done" onPress={() => router.back()} /></> : (
        <>
          <Choices label="Pick one" options={picks.map((p) => [p, p] as const)} value={text} onChange={setText} />
          {rec.recording ? <View style={{ alignItems: 'center' }}><VoiceLine level={rec.level} /></View> : <Field label="Or in your own words" value={text} onChangeText={setText} multiline />}
          <Button look="line" icon={rec.recording ? 'stop' : 'mic'} title={rec.recording ? 'Stop' : 'Say it instead'} busy={busy === 'say' && !rec.recording} onPress={speak} />
          <Problem text={problem} />
          <Button title="Send the cheer" busy={busy === 'send'} disabled={!text.trim() || rec.recording} onPress={send} />
        </>
      )}
    </Screen>
  );
}
