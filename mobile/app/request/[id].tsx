import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Done, Field, Note, Problem, Screen, T } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Request } from '@/lib/types';
import { ago } from '@/lib/when';

/** Someone asked Pal about me. Nothing reaches them until I choose. */
export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const request = useData<Request>(`/requests/${id}`);
  const { busy, problem, run } = useAction();
  const [own, setOwn] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const r = request.data;
  const name = r?.from.name ?? '';
  const answer = (key: string, body: object, said: string) => run(key, async () => { await api.post(`/requests/${id}`, body); setDone(said); });
  const papers = r && /\b(health|reports?|medicines?|papers?|prescriptions?)\b/i.test(r.question) && /\b(see|share|look)\b/i.test(r.question);

  return (
    <Screen title={`May Pal tell ${name || 'them'}?`} detail={r ? `${name} asked about you, ${ago(r.created_at).toLowerCase()}` : undefined} right={r && <Face name={name} picture={r.from.picture} color={r.from.color} />} {...request} onRefresh={request.refresh}>
      {r && (
        <>
          <Card tint={r.from.color}><T v="label" soft>{name} asked Pal</T><T v="lead" style={{ fontSize: 22, lineHeight: 30 }}>“{r.question}”</T></Card>
          {r.told && !done && <Card><T v="label" soft>Pal noted this from you, {ago(r.told.created_at).toLowerCase()}</T><T v="lead">{r.told.text}</T></Card>}
          <Problem text={problem} />
          {done ? (
            <><Done title={done === 'own' ? 'Pal will leave it to you' : `Okay, Pal will tell ${name}`} detail={done === 'own' ? 'Pal won’t mention that it asked you.' : 'The next time they talk to Pal. It shows in their app too.'} /><Button title="Done" onPress={() => router.back()} /></>
          ) : (
            <>
              {papers && <Button title={`Yes, share my health with ${name}`} busy={busy === 'share'} onPress={() => answer('share', { share: 'health', text: 'You can see my health in Pal now.' }, 'yes')} />}
              {r.told && !papers && <Button title="Yes, tell them that" busy={busy === 'yes'} onPress={() => answer('yes', { text: r.told!.text }, 'yes')} />}
              <Button look="line" title="Say only that I’m fine" busy={busy === 'fine'} onPress={() => answer('fine', { text: 'I’m fine now. Don’t worry.' }, 'yes')} />
              <Field label="Or say it your way" value={own} onChangeText={setOwn} multiline placeholder="Write what Pal should tell them" />
              {!!own.trim() && <Button title={`Tell ${name} this`} busy={busy === 'words'} onPress={() => answer('words', { text: own.trim() }, 'yes')} />}
              <Button look="line" title="I’ll tell them myself" busy={busy === 'own'} onPress={() => answer('own', {}, 'own')} />
            </>
          )}
          <Note tint="lavender" icon="lock" title="Pal never guesses" detail="If it isn’t sure, it asks you like this." />
        </>
      )}
    </Screen>
  );
}
