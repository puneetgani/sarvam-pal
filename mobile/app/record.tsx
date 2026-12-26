import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Done, Field, Item, Pair, Problem, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api, fileForm, OFFLINE } from '@/lib/api';
import { sendLater } from '@/lib/later';
import { languageName } from '@/lib/languages';
import { color } from '@/lib/theme';
import type { Person } from '@/lib/types';

/** Say it, read back what Pal heard, then send. */
export default function Record() {
  const { later, voice, story } = useLocalSearchParams<{ later?: string; voice?: string; story?: string }>();
  const clip = !!voice || !!story;
  const router = useRouter();
  const { people, find } = useFamily();
  const to = find(voice);
  const where = story ? 'your family stories' : to ? to.name : 'the family chat';
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [uri, setUri] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [kept, setKept] = useState(false);
  const [title, setTitle] = useState('');
  const [share, setShare] = useState<'*' | ''>('*');
  const length = useRef(0);
  const begun = useRef(false);
  const { start } = rec;

  const begin = useCallback(() => run('start', async () => { setUri(null); setText(null); await start(); }), [run, start]);
  useEffect(() => { if (!begun.current) { begun.current = true; begin(); } }, [begin]);

  const stop = () => run('stop', async () => {
    length.current = rec.seconds;
    const file = await rec.stop();
    setUri(file);
    if (!later) setText((await wordsIn(file)).text);
  });
  const keep = () => run('keep', async () => { if (uri) { await sendLater(uri); setKept(true); } });
  const send = () => run('send', async () => {
    if (clip) {
      const c = await api.post<{ id: string }>('/clips', fileForm(uri!, 'voice.m4a', 'audio/mp4', { kind: story ? 'story' : 'voice', to: story ? share : voice!, title: title.trim(), seconds: String(length.current) }));
      if (story) router.replace({ pathname: '/story/[id]', params: { id: c.id } }); else router.back();
      return;
    }
    await api.post('/chat', { text: text!.trim(), spoken: true }); router.back(); });

  const groups = new Map<string, Person[]>();
  for (const p of people) if (!p.me) groups.set(p.language, [...(groups.get(p.language) ?? []), p]);
  const clock = `${Math.floor(rec.seconds / 60)}:${String(rec.seconds % 60).padStart(2, '0')}`;

  return (
    <Screen bar={false} tone={color.blush} title={rec.recording ? 'Recording…' : kept ? 'Saved' : 'Your message'} detail={rec.recording ? `${clock}, to ${where}` : `To ${where}`}
      footer={(
        <View style={{ paddingHorizontal: 18, paddingBottom: 34, gap: 10 }}>
          <Problem text={problem === OFFLINE ? 'You’re not connected. Keep it, and Pal sends it when you are back.' : problem} />
          {kept ? <Button title="Done" onPress={() => router.back()} />
            : rec.recording ? <Pair><Button look="white" title="Delete" onPress={() => run('drop', async () => { await rec.stop(); router.back(); })} /><Button title="Stop" icon="stop" onPress={stop} /></Pair>
              : uri ? <><Pair><Button look="white" title="Delete" onPress={() => router.back()} />{(later || text === null) && !clip ? <Button title="Keep it" busy={busy === 'keep' || busy === 'stop'} onPress={keep} /> : <Button title="Send" busy={busy === 'send'} disabled={!text?.trim() || (!!story && !title.trim())} onPress={send} />}</Pair><Button look="white" icon="mic" title="Record again" disabled={!!busy} onPress={begin} /></>
                : <Button icon="mic" title="Start recording" busy={busy === 'start'} onPress={begin} />}
        </View>
      )}>
      {rec.recording && <View style={{ alignItems: 'center', paddingVertical: 90, gap: 24 }}><View style={{ transform: [{ scale: 1.6 }] }}><VoiceLine level={rec.level} /></View><T v="lead" center>Speak in any language</T></View>}
      {busy === 'stop' && <View style={{ paddingVertical: 60, gap: 16 }}><ActivityIndicator color={color.coral} /><T soft center>Writing down what you said</T></View>}
      {text !== null && !rec.recording && clip && <Card><T v="label" soft>What Pal heard</T><T v="said">{text || 'No words. Record it again.'}</T></Card>}
      {story && text !== null && !rec.recording && <><Field label="What’s this story called?" value={title} onChangeText={setTitle} placeholder="Our wedding day" maxLength={120} /><Choices label="Who may hear it?" options={[['*', 'The family'], ['', 'Only me for now']]} value={share} onChange={setShare} /></>}
      {to && !rec.recording && <Card><Item left={<Face name={to.name} picture={to.picture} color={to.color} size={44} />} title={to.joined ? `${to.name} hears your own voice` : `Pal tells ${to.name} what you said`} detail={to.joined ? undefined : 'On their next call, in their language'} /></Card>}
      {text !== null && !rec.recording && !clip && <Field label="What Pal heard. Change anything that’s wrong." value={text} onChangeText={setText} multiline style={{ minHeight: 120 }} />}
      {uri && later && !kept && !rec.recording && <T v="lead" center style={{ paddingVertical: 60 }}>Recorded. It stays on this phone until you’re connected again.</T>}
      {kept && <Done title="Kept on this phone" detail="Open Pal when you’re back online and it goes to the family chat." />}
      {!clip && !kept && groups.size > 0 && (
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
