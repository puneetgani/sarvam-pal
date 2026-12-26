import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Done, Field, Pair, Problem, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api, OFFLINE } from '@/lib/api';
import { sendLater } from '@/lib/later';
import { languageName } from '@/lib/languages';
import { color } from '@/lib/theme';
import type { Person } from '@/lib/types';

/** Say it, read back what Pal heard, then send. */
export default function Record() {
  const { later } = useLocalSearchParams<{ later?: string }>();
  const router = useRouter();
  const { people } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [uri, setUri] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const begun = useRef(false);
  const { start } = rec;

  const begin = useCallback(() => run('start', async () => { setUri(null); setText(null); await start(); }), [run, start]);
  useEffect(() => { if (!begun.current) { begun.current = true; begin(); } }, [begin]);

  const stop = () => run('stop', async () => {
    const file = await rec.stop();
    setUri(file);
    if (!later) setText((await wordsIn(file)).text);
  });
  const keep = () => run('keep', async () => { if (uri) { await sendLater(uri); setKept(true); } });
  const send = () => run('send', async () => { await api.post('/chat', { text: text!.trim(), spoken: true }); router.back(); });

  const groups = new Map<string, Person[]>();
  for (const p of people) if (!p.me) groups.set(p.language, [...(groups.get(p.language) ?? []), p]);
  const clock = `${Math.floor(rec.seconds / 60)}:${String(rec.seconds % 60).padStart(2, '0')}`;

  return (
    <Screen bar={false} tone={color.blush} title={rec.recording ? 'Recording…' : kept ? 'Saved' : 'Your message'} detail={rec.recording ? `${clock}, to the family chat` : 'To the family chat'}
      footer={(
        <View style={{ paddingHorizontal: 18, paddingBottom: 34, gap: 10 }}>
          <Problem text={problem === OFFLINE ? 'You’re not connected. Keep it, and Pal sends it when you are back.' : problem} />
          {kept ? <Button title="Done" onPress={() => router.back()} />
            : rec.recording ? <Pair><Button look="white" title="Delete" onPress={() => run('drop', async () => { await rec.stop(); router.back(); })} /><Button title="Stop" icon="stop" onPress={stop} /></Pair>
              : uri ? <><Pair><Button look="white" title="Delete" onPress={() => router.back()} />{later || text === null ? <Button title="Keep it" busy={busy === 'keep' || busy === 'stop'} onPress={keep} /> : <Button title="Send" busy={busy === 'send'} disabled={!text.trim()} onPress={send} />}</Pair><Button look="white" icon="mic" title="Record again" disabled={!!busy} onPress={begin} /></>
                : <Button icon="mic" title="Start recording" busy={busy === 'start'} onPress={begin} />}
        </View>
      )}>
      {rec.recording && <View style={{ alignItems: 'center', paddingVertical: 90, gap: 24 }}><View style={{ transform: [{ scale: 1.6 }] }}><VoiceLine level={rec.level} /></View><T v="lead" center>Speak in any language</T></View>}
      {busy === 'stop' && <View style={{ paddingVertical: 60, gap: 16 }}><ActivityIndicator color={color.coral} /><T soft center>Writing down what you said</T></View>}
      {text !== null && !rec.recording && <Field label="What Pal heard. Change anything that’s wrong." value={text} onChangeText={setText} multiline style={{ minHeight: 120 }} />}
      {uri && later && !kept && !rec.recording && <T v="lead" center style={{ paddingVertical: 60 }}>Recorded. It stays on this phone until you’re connected again.</T>}
      {kept && <Done title="Kept on this phone" detail="Open Pal when you’re back online and it goes to the family chat." />}
      {!kept && groups.size > 0 && (
        <Card>
          {[...groups].map(([l, who]) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {who.map((p) => <Face key={p.id} name={p.name} picture={p.picture} color={p.color} size={36} />)}
              <T v="said" style={{ flex: 1 }}>will {who.every((p) => p.joined) ? 'read' : 'get'} it in {languageName(l)}</T>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
