import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Empty, Field, Problem, RoundButton, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useSpeech } from '@/hooks/useSpeech';
import { API, api, authHeaders, fileForm } from '@/lib/api';
import { languageName } from '@/lib/languages';
import { color, deep, fontFor, tint } from '@/lib/theme';
import type { Message, Person } from '@/lib/types';
import { clock, daysAway, shortDay } from '@/lib/when';
import { both } from '@/lib/words';

const WAVE = [10, 18, 26, 14, 30, 22, 12, 24, 30, 16, 8, 20, 28, 14, 22, 10, 18, 12];

/** "Mummie and Papa read this in Kannada, Anu in Hindi" */
function readers(people: Person[], language: string) {
  const groups = new Map<string, string[]>();
  for (const p of people) if (!p.me && p.language !== language) groups.set(p.language, [...(groups.get(p.language) ?? []), p.name]);
  return [...groups].map(([l, names], i) => `${both(names)} ${i ? '' : names.length > 1 ? 'get this ' : 'gets this '}in ${languageName(l)}`).join(', ');
}

export default function Chat() {
  const { say } = useLocalSearchParams<{ say?: string }>();
  const chat = useData<Message[]>('/chat', 3000);
  const { people, find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const speech = useSpeech();
  const router = useRouter();
  const [picked, setPicked] = useState<{ uri: string; mime: string } | null>(null);
  const [caption, setCaption] = useState('');
  const [text, setText] = useState(say ?? '');
  const lastMine = chat.data?.findLast((m) => !!me && m.sender_id === me.id)?.id;

  const send = () => run('send', async () => {
    const body = text.trim();
    if (!body) return;
    await api.post('/chat', { text: body });
    setText('');
    await chat.load();
  });
  const photo = async (camera: boolean) => {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { Alert.alert('Pal needs the camera', 'Turn it on for Pal in your phone settings, or choose a photo.'); return; }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
    const a = (await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options))).assets?.[0];
    if (a) setPicked({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
  };
  const sendPhoto = () => run('photo', async () => {
    await api.post('/chat/photo', fileForm(picked!.uri, 'photo.jpg', picked!.mime, { caption: caption.trim() }));
    setPicked(null);
    setCaption('');
    await chat.load();
  });
  const choosePhoto = () => Alert.alert('Send a photo', undefined, [{ text: 'Take a photo', onPress: () => photo(true) }, { text: 'Choose a photo', onPress: () => photo(false) }, { text: 'Cancel', style: 'cancel' }]);

  return (
    <Screen title="Family chat" detail={me && `You read everything in ${languageName(me.language)}`} startAtEnd {...chat}
      right={(
        <Pressable style={{ flexDirection: 'row' }} accessibilityRole="button" accessibilityLabel={`With ${both(people.filter((p) => !p.me).map((p) => p.name))}. Who’s in this chat`} onPress={() => router.push('/chat-people')}>
          {people.filter((p) => !p.me).slice(0, 3).map((p, i) => <View key={p.id} style={i > 0 && { marginLeft: -10 }}><Face name={p.name} picture={p.picture} color={p.color} size={36} /></View>)}
        </Pressable>
      )}
      footer={(
        <View style={c.dock}>
          <Problem text={picked ? null : problem} />
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <RoundButton size={52} icon="camera" label="Send a photo" onPress={choosePhoto} />
            <TextInput accessibilityLabel="Message" placeholder="Write in your language" placeholderTextColor={color.hint} value={text} onChangeText={setText} multiline style={[c.input, { fontFamily: fontFor(text, 'SemiBold') }]} />
            {text.trim() ? <RoundButton size={52} icon="send" label="Send" fill={color.teal} tone={color.white} busy={busy === 'send'} onPress={send} />
              : <RoundButton size={52} icon="mic" label="Record a voice message" fill={color.teal} tone={color.white} onPress={() => router.push('/record')} />}
          </View>
        </View>
      )}>
      {!chat.data?.length && <Empty title="No messages yet" detail="Write or speak in your own language. Everyone reads it in theirs." />}
      {chat.data?.map((m) => {
        const from = find(m.sender_id);
        const path = `/chat/${m.id}/speech`;
        const on = speech.playing === path;
        const when = `${daysAway(m.created_at) === 0 ? '' : `${shortDay(m.created_at)}, `}${clock(m.created_at)}`;
        const open = () => router.push({ pathname: '/message/[id]', params: { id: m.id } });
        const words = (
          <>
            {m.photo && <Image source={{ uri: `${API}/chat/${m.id}/photo`, headers: authHeaders() }} accessibilityLabel={m.text || 'A photo'} resizeMode="cover" style={{ width: 240, height: 200, borderRadius: 14, marginBottom: m.text ? 6 : 0 }} />}
            {!!m.text && <T v="said">{m.text}</T>}
            {m.translation && <T v="small" tone={color.softOnTint} style={{ fontSize: 16, lineHeight: 22 }}>{m.translation}</T>}
          </>
        );
        if (!m.sender_id) {
          return (
            <View key={m.id} style={c.pal}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={c.palMark}><Icon name="mic" size={20} tone={color.white} /></View>
                <T v="label" tone={color.coralDeep} style={{ flex: 1 }}>Pal</T>
                <Listen name="Pal" on={on} onPress={() => speech.toggle(path)} />
              </View>
              <T v="said">{m.translation ?? m.text}</T>
            </View>
          );
        }
        if (me && m.sender_id === me.id) {
          return (
            <View key={m.id} style={{ gap: 4, alignItems: 'flex-end' }}>
              <Pressable accessibilityRole="button" accessibilityHint="See it in every language" onPress={open} style={[c.bubble, { backgroundColor: tint[me.color], borderBottomRightRadius: 6 }]}>{words}</Pressable>
              <Pressable onPress={open} hitSlop={8}><T v="tiny" soft style={{ textAlign: 'right', textDecorationLine: m.id === lastMine ? 'underline' : 'none' }}>{m.id === lastMine ? readers(people, m.language) || when : when}</T></Pressable>
            </View>
          );
        }
        const name = from?.name ?? 'Someone';
        const c1 = from?.color ?? 'peach';
        return (
          <View key={m.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <Face name={name} color={c1} size={36} />
            <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
              <T v="tiny" soft>{name}, {when}</T>
              <View style={[c.bubble, { backgroundColor: tint[c1], borderBottomLeftRadius: 6 }]}>
                {m.spoken ? (
                  <>
                    <Pressable accessibilityRole="button" accessibilityLabel={on ? 'Stop' : `Listen to ${name}’s message`} onPress={() => speech.toggle(path)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={c.play}><Icon name={on ? 'stop' : 'play'} size={20} /></View>
                      {WAVE.map((h, i) => <View key={i} style={{ width: 4, height: h, borderRadius: 2, marginLeft: i ? -6 : 0, backgroundColor: deep[c1] }} />)}
                    </Pressable>
                    <View style={{ gap: 2, marginTop: 8 }}>{words}</View>
                  </>
                ) : <Pressable accessibilityRole="button" accessibilityHint="See it in every language" onPress={open} style={{ gap: 4 }}>{words}</Pressable>}
              </View>
            </View>
            {!m.spoken && !!m.text && <Listen name={name} on={on} onPress={() => speech.toggle(path)} />}
          </View>
        );
      })}
      <Sheet title="Send this photo" open={!!picked} onClose={() => setPicked(null)}>
        {picked && <Image source={{ uri: picked.uri }} accessibilityLabel="The photo you picked" resizeMode="cover" style={{ width: '100%', height: 280, borderRadius: 18 }} />}
        <Field label="Say what it is" value={caption} onChangeText={setCaption} placeholder="This rangoli for the front door?" maxLength={200} />
        <T v="small" soft>Pal reads these words out to anyone who gets the chat by phone.</T>
        <Problem text={problem} />
        <Button title="Send it" busy={busy === 'photo'} onPress={sendPhoto} />
      </Sheet>
    </Screen>
  );
}

function Listen({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={on ? 'Stop' : `Listen to ${name}’s message`} onPress={onPress} hitSlop={6} style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={on ? 'stop' : 'hear'} size={22} tone={color.soft} />
    </Pressable>
  );
}

const c = StyleSheet.create({
  dock: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 18, gap: 8, width: '100%', maxWidth: 620, alignSelf: 'center' },
  input: { flex: 1, minHeight: 52, maxHeight: 130, borderWidth: 1.5, borderColor: color.line, borderRadius: 26, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, fontSize: 18, color: color.ink, backgroundColor: color.white },
  bubble: { maxWidth: 292, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, gap: 4 },
  play: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' },
  pal: { backgroundColor: color.white, borderRadius: 22, padding: 16, gap: 10 },
  palMark: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.coral, alignItems: 'center', justifyContent: 'center' },
});
