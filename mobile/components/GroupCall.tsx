import { AudioSession, useIOSAudioManagement } from '@livekit/react-native';
import { AudioModule } from 'expo-audio';
import { useRouter } from 'expo-router';
import { Room, RoomEvent } from 'livekit-client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Face } from '@/components/Picture';
import { Button, Header, Holder, Note, RoundButton, Rows, s, T } from '@/components/ui';
import { useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import { both } from '@/lib/words';

type Join = { call_id: string; url: string; token: string };

/** Everyone with the app, talking to each other. Pal isn't in the room, and nothing is recorded. */
export default function GroupCall() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { people } = useFamily();
  const [room] = useState(() => new Room());
  const [state, setState] = useState<'joining' | 'on' | 'over'>('joining');
  const [problem, setProblem] = useState('');
  const [inside, setInside] = useState<string[]>([]);
  const [loud, setLoud] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const call = useRef('');
  const gone = useRef(false);
  useIOSAudioManagement(room, true);

  const join = useCallback(async () => {
    setProblem('');
    setState('joining');
    try {
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted) { router.replace('/mic-off'); return; }
      const c = await api.post<Join>('/family-call');
      if (gone.current) { api.post(`/family-call/${c.call_id}/here?leaving=true`).catch(() => {}); return; }
      call.current = c.call_id;
      await AudioSession.startAudioSession();
      await room.connect(c.url, c.token);
      if (gone.current) { room.disconnect(); return; }
      await room.localParticipant.setMicrophoneEnabled(true);
      setState('on');
    } catch (e) {
      if (!gone.current) { setProblem((e as Error).message || 'The call didn’t connect.'); setState('over'); }
    }
  }, [room, router]);

  useEffect(() => {
    gone.current = false;
    const who = () => setInside([...room.remoteParticipants.values()].map((p) => p.identity));
    const speaking = (now: { identity: string }[]) => setLoud(now.map((p) => p.identity));
    const over = () => { if (!gone.current) setState('over'); };
    room.on(RoomEvent.ParticipantConnected, who).on(RoomEvent.ParticipantDisconnected, who).on(RoomEvent.Connected, who).on(RoomEvent.ActiveSpeakersChanged, speaking).on(RoomEvent.Disconnected, over);
    const start = setTimeout(join, 0);
    // The server shows the others that a call is on for as long as this keeps arriving.
    const here = setInterval(() => { if (call.current) api.post(`/family-call/${call.current}/here`).catch(() => {}); }, 10000);
    return () => {
      gone.current = true;
      clearTimeout(start);
      clearInterval(here);
      room.removeAllListeners();
      room.disconnect();
      AudioSession.stopAudioSession();
      if (call.current) api.post(`/family-call/${call.current}/here?leaving=true`).catch(() => {});
    };
  }, [room, join]);

  const mute = async () => { try { await room.localParticipant.setMicrophoneEnabled(muted); setMuted(!muted); } catch { setProblem('The microphone didn’t change. Try again.'); } };
  const others = people.filter((p) => !p.me);
  const app = others.filter((p) => p.joined);
  const phone = others.filter((p) => !p.joined);
  const tongues = [...new Set(others.filter((p) => p.joined).map((p) => languageName(p.language)))];
  const action = (icon: 'mic' | 'plus', label: string, onPress: () => void, on = false) => <View style={{ alignItems: 'center', gap: 6, width: 84 }}><RoundButton icon={icon} label={label} size={64} fill={on ? color.ink : color.white} tone={on ? color.white : color.ink} onPress={onPress} /><T v="label">{label}</T></View>;
  return (
    <View style={{ flex: 1, backgroundColor: color.blush, paddingTop: insets.top }}>
      <Header title="Family call" detail={state === 'joining' ? 'Joining…' : state === 'over' ? 'You’re not on the call' : inside.length ? `${inside.length + 1} of you are on` : 'Waiting for someone to join'} />
      <ScrollView contentContainerStyle={[s.content, { gap: 14, paddingBottom: 16 }]}>
        <Rows items={app.map((p) => {
          const on = inside.includes(p.id);
          return { key: p.id, title: p.name, detail: on ? (loud.includes(p.id) ? 'Speaking' : 'On the call') : 'Sees it in What’s new', left: <Face name={p.name} picture={p.picture} color={p.color} />, right: <Holder icon={on ? 'phone' : 'clock'} size={40} fill={on ? tint.green : tint.yellow} /> };
        })} />
        {!app.length && <Note icon="family" title="Nobody else has the app yet" detail="Invite someone, and you can talk here together." onPress={() => router.replace('/family/invite')} />}
        {phone.length > 0 && <Note icon="phone" title={`${both(phone.map((p) => p.name))} can’t join from ${phone.length > 1 ? 'keypad phones' : 'a keypad phone'}`} detail="Pal can’t bring a phone call into this one yet. Ring them on speaker." />}
        {tongues.length > 0 && <Note tint="blue" icon="globe" title="You hear each other directly" detail={`Pal isn’t on this call, so it doesn’t translate or keep anything. They speak ${both(tongues)}.`} />}
        {!!problem && <T center tone={color.coralDeep}>{problem}</T>}
        {state === 'over' && <Button title="Join again" onPress={join} />}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: 24, paddingBottom: insets.bottom + 12, paddingTop: 8 }}>
        {action('mic', muted ? 'Muted' : 'Mute', mute, muted)}
        <View style={{ alignItems: 'center', gap: 6 }}><RoundButton icon="phone" label="End" size={80} fill={color.coralDeep} tone={color.white} onPress={() => router.back()} /><T v="label">End</T></View>
        {action('plus', 'Add', () => router.replace('/family/invite'))}
      </View>
    </View>
  );
}
