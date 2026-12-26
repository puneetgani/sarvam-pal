import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Choices, Done, Field, Heading, Pair, Problem, Rows, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { useSpeech } from '@/hooks/useSpeech';
import { api } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { ago } from '@/lib/when';
import { both } from '@/lib/words';

type Draft = { id: string; text: string; language: string; for: string };
type Sent = { id: string; to_id: string; text: string; kind: string; created_at: string; delivered_at: string | null };

/** Something Pal says to someone for you, the next time they talk. */
export default function Send() {
  const params = useLocalSearchParams<{ to?: string; text?: string }>();
  const router = useRouter();
  const { people, find } = useFamily();
  const sent = useData<Sent[]>('/sent');
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const speech = useSpeech();
  const [to, setTo] = useState<string[]>(params.to ? params.to.split(',') : []);
  const [text, setText] = useState(params.text ?? '');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [done, setDone] = useState('');
  const others = people.filter((p) => !p.me);
  const names = to.map((i) => find(i)?.name ?? '').filter(Boolean);
  const first = find(to[0]);
  const fresh = draft && draft.for === `${to[0]}|${text.trim()}` ? draft : null;
  const path = fresh ? `/drafts/${fresh.id}/speech` : '';

  const speak = () => run('say', async () => {
    if (!rec.recording) { setDone(''); await rec.start(); return; }
    setText((await wordsIn(await rec.stop())).text);
  });
  const hear = () => run('hear', async () => {
    const d = await api.post<Omit<Draft, 'for'>>('/drafts', { text: text.trim(), person_id: to[0] });
    setDraft({ ...d, for: `${to[0]}|${text.trim()}` });
  });
  const send = () => run('send', async () => {
    sent.replace(await api.post('/messages', { to, text: text.trim() }));
    setDone(both(names));
    setText('');
  });

  return (
    <Screen title="Send a message" detail="Pal says it to them in their language" {...sent} loading={false} onRefresh={sent.refresh}>
      <Choices label="Who is it for?" options={others.map((p) => [p.id, p.name] as const)} value={to} onChange={(v) => setTo(to.includes(v) ? to.filter((x) => x !== v) : [...to, v])} />
      {rec.recording ? (
        <Card style={{ alignItems: 'center' }}><T v="label" soft>Listening. Speak in any language.</T><VoiceLine level={rec.level} /></Card>
      ) : <Field label="What should Pal say?" value={text} onChangeText={(t) => { setText(t); setDone(''); }} multiline placeholder="I’m on the Friday evening train." style={{ minHeight: 92 }} />}
      <Button look="line" icon={rec.recording ? 'stop' : 'mic'} title={rec.recording ? 'Stop' : text ? 'Say it again' : 'Say it instead'} busy={busy === 'say' && !rec.recording} onPress={speak} />
      {first && !!text.trim() && !rec.recording && (
        <Card tint={first.color}>
          <T v="label" soft>What {first.name} will hear, in {languageName(first.language)}</T>
          {fresh ? <T v="lead">{fresh.text}</T> : <T>Pal translates it when they talk. You can check it first.</T>}
          {fresh ? <Button small look="white" icon={speech.playing === path ? 'stop' : 'play'} title={speech.playing === path ? 'Stop' : 'Hear it first'} onPress={() => speech.toggle(path)} /> : <Button small look="white" title="See it in their language" busy={busy === 'hear'} onPress={hear} />}
        </Card>
      )}
      <Problem text={problem} />
      {done ? (
        <>
          <Done title={`Pal will tell ${done}`} detail="The next time they talk to Pal. It shows below when it’s been heard." />
          <Pair><Button look="line" title="Done" onPress={() => router.back()} /><Button look="line" title="Pal’s next call" onPress={() => router.push({ pathname: '/calling/[id]', params: { id: to[0] } })} /></Pair>
        </>
      ) : <Button title={names.length ? `Send it to ${both(names)}` : 'Send it'} busy={busy === 'send'} disabled={!to.length || !text.trim() || rec.recording} onPress={send} />}
      {!!sent.data?.length && (
        <View style={{ gap: 14 }}>
          <Heading>Sent before</Heading>
          <Rows items={sent.data.slice(0, 6).map((m) => ({
            key: m.id, title: `${find(m.to_id)?.name ?? 'Someone'}: ${m.text}`, detail: m.delivered_at ? `Heard, ${ago(m.delivered_at).toLowerCase()}` : 'Not heard yet',
            right: m.delivered_at ? undefined : <Button small look="line" title="Take back" label={`Take back: ${m.text}`} busy={busy === m.id} onPress={() => run(m.id, async () => sent.replace(await api.delete(`/sent/${m.id}`)))} />,
          }))} />
        </View>
      )}
    </Screen>
  );
}
