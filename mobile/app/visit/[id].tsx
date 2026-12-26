import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Done, Empty, Field, Note, OrSay, Problem, RoundButton, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { CalendarEvent } from '@/lib/types';
import { clock, dayName } from '@/lib/when';

/** A doctor's visit, and what to ask there. */
export default function Visit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const event = useData<CalendarEvent>(`/events/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [question, setQuestion] = useState<string | null>(null);
  const [told, setTold] = useState(false);
  const e = event.data;
  const who = find(e?.person_id);
  const theirs = who && !who.me ? who.name : null;
  const save = (questions: string[]) => run('save', async () => { event.replace(await api.patch(`/events/${id}`, { questions })); setQuestion(null); });
  const read = () => run('read', async () => {
    await api.post('/messages', { to: [who!.id], text: `For ${e!.title}, ask the doctor: ${e!.questions.map((q, i) => `${i + 1}. ${q}`).join(' ')}`.slice(0, 480) });
    setTold(true);
  });
  return (
    <Screen title={e ? `Visit, ${dayName(e.starts_at, true).toLowerCase()}`.replace(/, (\w)/, (_, c) => `, ${c.toUpperCase()}`) : ''} detail={e ? `${e.title}, ${clock(e.starts_at)}` : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...event} onRefresh={event.refresh}>
      {e && !e.health_shared && <Empty title={`${who?.name} keeps health private`} detail="They can share it with you under What Pal may share." />}
      {e?.health_shared && (
        <>
          {who && !!e.place && <Note tint="yellow" art="car" title={e.ride_by ? 'The ride is taken care of' : who.me ? 'Do you have a ride?' : `Does ${who.name} have a ride?`} detail={e.ride_by ? `By ${find(e.ride_by)?.me ? 'you' : find(e.ride_by)?.name}` : 'No one is arranging one yet'} onPress={() => router.push({ pathname: '/ride/[id]', params: { id } })} />}
          <Card>
            <T v="strong" style={{ fontSize: 18 }}>Questions to ask</T>
            {!e.questions.length && <T soft>None yet. A report can suggest some.</T>}
            {e.questions.map((q, i) => (
              <View key={q} style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: tint.lavender, alignItems: 'center', justifyContent: 'center' }}><T v="label" maxFontSizeMultiplier={1.2}>{i + 1}</T></View>
                <T v="said" style={{ flex: 1, paddingTop: 3 }}>{q}</T>
                <RoundButton icon="close" size={32} fill="transparent" tone={color.soft} label={`Remove: ${q}`} onPress={() => save(e.questions.filter((x) => x !== q))} />
              </View>
            ))}
            <Button small look="line" icon="plus" title="Add a question" onPress={() => setQuestion('')} style={{ alignSelf: 'flex-start' }} />
          </Card>
          <Problem text={question === null ? problem : null} />
          {theirs && e.questions.length > 0 && (told ? <Done title={`Pal will read them to ${theirs}`} detail="The next time they talk." /> : <Button title={`Read ${theirs} the questions`} busy={busy === 'read'} onPress={read} />)}
          {theirs && new Date(e.starts_at) < new Date() && <Button look="line" title={`Ask ${theirs} how it went`} onPress={() => router.push({ pathname: '/calling/[id]', params: { id: who!.id } })} />}
          {new Date(e.starts_at) < new Date() && <Button title={e.outcome ? 'What the doctor said' : 'Write down what the doctor said'} onPress={() => router.push({ pathname: '/visit/said/[id]', params: { id } })} />}
          {who && <Button look="line" title="Book another visit" onPress={() => router.push({ pathname: '/visit/book', params: { person: who.id, about: e.title } })} />}
          <OrSay>{`Or say “Pal, remind ${theirs ?? 'me'} to take the old reports.”`}</OrSay>
        </>
      )}
      <Sheet title="A question for the doctor" open={question !== null} onClose={() => setQuestion(null)}>
        <Field label="What should be asked?" value={question ?? ''} onChangeText={setQuestion} multiline maxLength={200} placeholder="Is it time for new spectacles?" autoFocus />
        <Problem text={problem} />
        <Button title="Add it" busy={busy === 'save'} disabled={!question?.trim()} onPress={() => save([...new Set([...e!.questions, question!.trim()])])} />
      </Sheet>
    </Screen>
  );
}
