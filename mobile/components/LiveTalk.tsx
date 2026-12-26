import { useAgent, useLocalParticipant, useRoomContext, useSessionMessages } from '@livekit/components-react';
import { AudioSession, useIOSAudioManagement, useTrackVolume } from '@livekit/react-native';
import { useRouter } from 'expo-router';
import type { LocalAudioTrack, RemoteAudioTrack } from 'livekit-client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { Badge, pictureFor } from '@/components/Picture';
import { Button, Card, Header, Item, OrSay, Problem, s, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useConnection } from '@/hooks/useConnection';
import { useData } from '@/hooks/useData';
import { color, tint } from '@/lib/theme';
import { capital } from '@/lib/words';

type Ask = { id: string; summary: string };
type Outcome = { status: string; summary: string; needed: string[] };

export default function LiveTalk() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { connect, disconnect, callId, problem } = useConnection();
  const [ended, setEnded] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    AudioSession.startAudioSession();
    if (!started.current) { started.current = true; connect(); }
    return () => { AudioSession.stopAudioSession(); };
  }, [connect]);
  // Leaving this screen in any way hangs up.
  const hangUp = useRef(disconnect);
  useEffect(() => { hangUp.current = disconnect; }, [disconnect]);
  useEffect(() => () => { hangUp.current(); }, []);

  if (problem) {
    return (
      <View style={[t.page, { paddingTop: insets.top }]}>
        <Header title="Pal couldn’t join" detail={problem} />
        <View style={[s.content, { gap: 10 }]}>
          <Button title="Try again" onPress={connect} />
          <Button look="white" title="Go back" onPress={() => router.back()} />
        </View>
      </View>
    );
  }
  if (ended) return <After callId={callId} onDone={() => router.back()} />;
  return <Live onEnd={() => { setEnded(true); disconnect(); }} onWrite={() => { disconnect(); router.replace('/chat'); }} />;
}

function Live({ onEnd, onWrite }: { onEnd: () => void; onWrite: () => void }) {
  const insets = useSafeAreaInsets();
  const room = useRoomContext();
  const { state, microphoneTrack } = useAgent();
  const { microphoneTrack: mine } = useLocalParticipant();
  const { messages } = useSessionMessages();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const log = useRef<ScrollView>(null);

  useIOSAudioManagement(room, true);
  const palVolume = useTrackVolume(microphoneTrack?.publication?.track as RemoteAudioTrack | undefined);
  const myVolume = useTrackVolume(mine?.track as LocalAudioTrack | undefined);

  useEffect(() => {
    room.registerTextStreamHandler('pal.action', async (reader) => {
      try {
        const next = JSON.parse(await reader.readAll());
        setAsk(next.id ? next : null);
        setDeciding(false);
      } catch { /* the call ended while this was arriving */ }
    });
    return () => room.unregisterTextStreamHandler('pal.action');
  }, [room]);

  const decide = useCallback(async (yes: boolean) => {
    const agent = [...room.remoteParticipants.values()].find((p) => p.isAgent);
    if (!ask || !agent) return;
    setDeciding(true);
    setProblem(null);
    try {
      await room.localParticipant.performRpc({ destinationIdentity: agent.identity, method: 'decide', payload: JSON.stringify({ id: ask.id, yes }), responseTimeout: 20000 });
    } catch {
      setProblem("Pal didn't get that. Tap again, or just say it.");
      setDeciding(false);
    }
  }, [ask, room]);

  // Someone spoke, and no words came of it: say so rather than sit there listening.
  const [unheard, setUnheard] = useState(false);
  const count = messages.length;
  const loud = useRef(0);
  const volume = useRef(0);
  useEffect(() => { volume.current = myVolume; }, [myVolume]);
  useEffect(() => {
    loud.current = 0;
    setUnheard(false);
    if (state !== 'listening') return;
    let quiet = 0;
    const timer = setInterval(() => {
      if (volume.current > 0.12) { loud.current += 0.25; quiet = 0; } else quiet += 0.25;
      if (loud.current >= 1 && quiet >= 4) setUnheard(true);
    }, 250);
    return () => clearInterval(timer);
  }, [state, count]);

  const speaking = state === 'speaking';
  const heading = unheard ? 'Sorry, say that again?' : speaking ? 'Pal is speaking' : state === 'thinking' ? 'Thinking…' : state === 'listening' ? 'Listening…'
    : state === 'failed' ? 'Pal is not answering' : state === 'disconnected' ? 'The call has ended' : 'Calling Pal…';

  return (
    <View style={[t.page, { paddingTop: insets.top }]}>
      <View accessibilityLiveRegion="polite"><Header title={heading} detail={unheard ? 'Pal didn’t catch it' : 'Speak in any language'} onBack={onEnd} /></View>
      <ScrollView ref={log} style={{ flex: 1 }} contentContainerStyle={[s.content, { gap: 12, paddingBottom: 16 }]} onContentSizeChange={() => log.current?.scrollToEnd({ animated: true })}>
        {messages.map((m) => {
          const pal = !m.from?.isLocal;
          const text = m.message?.trim();
          return text ? (
            <View key={m.id} style={[t.bubble, pal ? t.pal : t.mine]}><T v="said" accessibilityLabel={`${pal ? 'Pal' : 'You'}: ${text}`}>{text}</T></View>
          ) : null;
        })}
        {ask && (
          <>
            {/* Pal says this aloud as well. Written here, a yes always answers something on the screen. */}
            <View style={[t.bubble, t.pal, { backgroundColor: tint.yellow }]}><T v="said">{ask.summary}</T></View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button small title="Yes" busy={deciding} onPress={() => decide(true)} style={{ minWidth: 104 }} />
              <Button small look="line" title="Not now" disabled={deciding} onPress={() => decide(false)} />
            </View>
          </>
        )}
        {unheard && !ask && (
          <>
            <T v="strong">Or do this</T>
            <Button look="white" title="Write it instead" onPress={onWrite} />
            <Button look="white" title="Never mind" onPress={onEnd} />
          </>
        )}
        <Problem text={problem} />
      </ScrollView>
      <View style={[t.dock, { paddingBottom: insets.bottom + 8 }]}>
        <VoiceLine level={speaking ? palVolume : myVolume} />
        <Pressable accessibilityRole="button" accessibilityLabel="Stop talking" onPress={onEnd} style={({ pressed }) => [t.stop, pressed && { transform: [{ scale: 0.95 }] }]}>
          <Icon name="mic" size={40} tone={color.white} />
        </Pressable>
        <OrSay>{ask ? 'Tap a button or just say it' : unheard ? 'It helps to move somewhere quieter' : 'Tap to end the call'}</OrSay>
      </View>
    </View>
  );
}

function After({ callId, onDone }: { callId: string | null; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const { data, error } = useData<Outcome>(callId ? `/calls/${callId}` : null, 1500);
  const done = data?.status === 'done';
  const lost = data?.status === 'unfinished' || !!error || !callId;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 30000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <Header title="Your call" detail={done || lost ? 'What Pal noted' : 'Pal is noting what matters'} onBack={onDone} />
      <ScrollView contentContainerStyle={[s.content, { gap: 16, paddingBottom: 24 }]}>
        {!done && !lost && !slow && <ActivityIndicator color={color.coral} style={{ marginTop: 24 }} />}
        {!done && !lost && slow && <Card><Item title="This is taking longer than usual" detail="You don’t have to wait. If Pal notes anything, it will be under Past calls." /></Card>}
        {lost && <Card><Item title="Pal couldn’t write this call up" detail="Anything it added during the call is saved." /></Card>}
        {done && data.needed.length > 0 && (
          <Card tint="yellow">
            <T v="label" tone={color.softOnTint}>What’s needed</T>
            {data.needed.map((n) => <Item key={n} left={<Badge name={pictureFor(n)} />} title={capital(n)} />)}
          </Card>
        )}
        {done && (
          <Card>
            <T v="label" soft>What you said</T>
            <T>{data.summary || 'Nothing to note from this call.'}</T>
          </Card>
        )}
        {done && !!data.summary && <OrSay>Only people you share your calls with can read this.</OrSay>}
      </ScrollView>
      <View style={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 12 }}><Button title="Done" onPress={onDone} /></View>
    </View>
  );
}

const t = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.blush },
  bubble: { maxWidth: '82%', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 20 },
  pal: { backgroundColor: color.white, alignSelf: 'flex-start', borderBottomLeftRadius: 6 },
  mine: { backgroundColor: tint.blue, alignSelf: 'flex-end', borderBottomRightRadius: 6 },
  dock: { alignItems: 'center', gap: 12, backgroundColor: color.white, borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 18 },
  stop: { width: 84, height: 84, borderRadius: 42, backgroundColor: color.coral, alignItems: 'center', justifyContent: 'center' },
});
