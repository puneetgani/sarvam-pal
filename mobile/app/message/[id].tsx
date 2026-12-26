import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Image, useWindowDimensions, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Done, Field, Note, Pair, Problem, RoundButton, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useSpeech } from '@/hooks/useSpeech';
import { API, api, authHeaders } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { tint } from '@/lib/theme';
import type { Languages } from '@/lib/types';
import { ago, clock } from '@/lib/when';
import { both } from '@/lib/words';

/** One chat message: the photo in it, and how everyone else gets the words. */
export default function MessageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const message = useData<Languages>(`/chat/${id}/languages`);
  const { find, me } = useFamily();
  const { width } = useWindowDimensions();
  const { busy, problem, run } = useAction();
  const speech = useSpeech();
  const [wrong, setWrong] = useState<{ language: string; problem: string } | null>(null);
  const [fixed, setFixed] = useState(false);
  const m = message.data;
  const from = find(m?.sender_id);
  const mine = !!me && m?.sender_id === me.id;
  const name = mine ? 'You' : from?.name ?? 'Pal';
  const others = m?.readers.filter((r) => r.language !== m.language && r.text) ?? [];
  const side = Math.min(width, 620) - 36;
  const blind = m?.photo ? m.readers.flatMap((r) => r.people).map((x) => find(x)).filter((p) => p && !p.joined && p.has_phone).map((p) => p!.name) : [];
  const fix = () => run('fix', async () => { message.replace(await api.post(`/chat/${id}/languages/${wrong!.language}`, { problem: wrong!.problem })); setWrong(null); setFixed(true); });

  return (
    <Screen title={m?.photo ? (mine ? 'Your photo' : `${name}’s photo`) : 'In every language'} detail={m ? (m.photo ? ago(m.created_at) : `${name} wrote this at ${clock(m.created_at)}`) : undefined} right={m?.photo && from && <Face name={from.name} picture={from.picture} color={from.color} />} {...message} onRefresh={message.refresh}>
      {m && (
        <>
          {m.photo && <Image source={{ uri: `${API}/chat/${id}/photo`, headers: authHeaders() }} accessibilityLabel={m.text || `A photo from ${name}`} resizeMode="cover" style={{ width: side, height: side * 0.88, borderRadius: 22, backgroundColor: tint[from?.color ?? 'lavender'] }} />}
          {m.photo && !!m.text && <T v="lead" center>“{m.text}”</T>}
          {blind.length > 0 && <Note tint="pink" title={`${both(blind)} can’t see photos`} detail={m.text ? 'Pal tells them about it on their next call, using the words with it.' : 'Pal can only say that a photo came. Add a few words next time.'} />}
          {!m.photo && (
            <Card tint={from?.color ?? undefined}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>{from && <Face name={from.name} picture={from.picture} color={from.color} size={40} ring={2.5} />}<T v="strong">{name}, in {languageName(m.language)}</T></View>
              <T v="lead">{m.text}</T>
            </Card>
          )}
          {others.map((r) => {
            const path = `/chat/${id}/languages/${r.language}/speech`;
            const who = r.people.map((x) => find(x)).filter((p) => !!p);
            return (
              <Card key={r.language}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Face name={who[0]?.name ?? '?'} picture={who[0]?.picture} color={who[0]?.color} size={38} />
                  <T v="strong" style={{ flex: 1 }}>{both(who.map((p) => (p!.me ? 'You' : p!.name)))}, {languageName(r.language)}</T>
                  <RoundButton icon={speech.playing === path ? 'stop' : 'play'} fill="#F0F0F3" label={speech.playing === path ? 'Stop' : `Hear it in ${languageName(r.language)}`} onPress={() => speech.toggle(path)} />
                </View>
                <T v="said">{r.text}</T>
              </Card>
            );
          })}
          <Problem text={wrong ? null : problem} />
          {fixed && <Done title="Translated again" detail="Everyone who reads that language sees the new words." />}
          {others.length > 0 && <Button look="line" title="Something’s wrong in a translation" onPress={() => { setFixed(false); setWrong({ language: others[0].language, problem: '' }); }} />}
          {m.photo && !mine && (
            <Pair>
              <Button icon="mic" title="Reply by voice" onPress={() => router.push('/record')} />
              <Button look="line" title="Lovely!" busy={busy === 'love'} onPress={() => run('love', async () => { await api.post('/chat', { text: 'Lovely!' }); router.dismissTo('/chat'); })} />
            </Pair>
          )}
        </>
      )}
      <Sheet title="What’s wrong?" open={!!wrong} onClose={() => setWrong(null)}>
        {wrong && (
          <>
            {others.length > 1 && <Choices label="In which language?" options={others.map((r) => [r.language, languageName(r.language)] as const)} value={wrong.language} onChange={(language) => setWrong({ ...wrong, language })} />}
            <Field label="Tell Pal what’s wrong" value={wrong.problem} onChangeText={(p) => setWrong({ ...wrong, problem: p })} multiline placeholder="It says Thursday. I wrote Friday." />
            <Problem text={problem} />
            <Button title="Translate it again" busy={busy === 'fix'} disabled={!wrong.problem.trim()} onPress={fix} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
