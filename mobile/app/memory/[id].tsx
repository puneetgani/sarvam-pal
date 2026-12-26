import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Field, Problem, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Memory } from '@/lib/types';
import { ago } from '@/lib/when';

export default function PutRight() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const memories = useData<Memory[]>('/memories');
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [text, setText] = useState<string | null>(null);
  const [secret, setSecret] = useState<boolean | null>(null);
  const m = memories.data?.find((x) => x.id === id && x.mine);
  const who = find(m?.owner_id);
  const words = text ?? m?.text ?? '';
  const only = secret ?? m?.private ?? false;
  const changed = !!m && ((!!words.trim() && words.trim() !== m.text) || only !== m.private);
  const speak = () => run('say', async () => { if (!rec.recording) { await rec.start(); return; } setText((await wordsIn(await rec.stop())).text); });
  const save = () => run('save', async () => {
    await api.patch(`/memories/${id}`, { ...(words.trim() !== m!.text && { text: words.trim() }), private: only });
    router.back();
  });
  const forget = () => Alert.alert('Forget this?', `“${m!.text}” is deleted for good.`, [
    { text: 'Keep', style: 'cancel' }, { text: 'Forget', style: 'destructive', onPress: () => run('forget', async () => { await api.delete(`/memories/${id}`); router.back(); }) },
  ]);
  return (
    <Screen bar={false} title="Put it right" detail={m?.text} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...memories} onRefresh={memories.refresh}
      footer={m && (
        <View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 10 }}>
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} disabled={!changed || !words.trim() || rec.recording} onPress={save} />
          <Button look="line" tone={color.coralDeep} title="Forget this" busy={busy === 'forget'} onPress={forget} />
        </View>
      )}>
      {!m && <Empty title="That’s no longer there" detail="Pal may have forgotten it already." />}
      {m && (
        <>
          {rec.recording ? <Card style={{ alignItems: 'center' }}><T v="label" soft>Listening</T><VoiceLine level={rec.level} /></Card> : <Field label="What should Pal remember?" value={words} onChangeText={setText} multiline />}
          <Button look="line" icon={rec.recording ? 'stop' : 'mic'} title={rec.recording ? 'Stop' : 'Say it instead'} busy={busy === 'say' && !rec.recording} onPress={speak} />
          <Choices label="Who may know this?" options={[['shared', 'People I share with'], ['private', 'Only me']]} value={only ? 'private' : 'shared'} onChange={(v) => setSecret(v === 'private')} />
          <Card>
            <T v="label" soft>Where this came from</T>
            <T v="lead">You told Pal, {ago(m.created_at).toLowerCase()}</T>
          </Card>
        </>
      )}
    </Screen>
  );
}
