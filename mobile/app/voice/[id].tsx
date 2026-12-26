import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { SoundLine } from '@/components/Sound';
import { Button, Card, RoundButton, Screen, T } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { useSound } from '@/hooks/useSound';
import { color } from '@/lib/theme';
import type { Clip } from '@/lib/types';
import { ago } from '@/lib/when';

/** Something someone recorded for you, in their own voice. */
export default function HearVoice() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const clip = useData<Clip>(`/clips/${id}`);
  const { find } = useFamily();
  const sound = useSound(`/clips/${id}/sound`);
  const c = clip.data;
  const who = find(c?.person_id);
  const name = who?.name ?? 'Someone';
  return (
    <Screen title={who?.me ? 'Your voice' : `${name}’s voice`} detail={c ? `${c.recorded ? 'They recorded this' : 'Read out by Pal'}, ${ago(c.created_at).toLowerCase()}` : undefined} {...clip} onRefresh={clip.refresh}>
      {c && who && (
        <>
          <Card tint={who.color} style={{ alignItems: 'center', paddingVertical: 24 }}><Face name={who.name} picture={who.picture} color={who.color} size={146} ring={6} /></Card>
          <Card>
            <SoundLine at={sound.at} length={sound.length || c.seconds} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Button small look="line" title={sound.slow ? 'Normal' : 'Slower'} onPress={sound.slower} />
              <RoundButton icon={sound.playing ? 'stop' : 'play'} label={sound.playing ? 'Stop' : 'Play'} size={70} fill={color.teal} tone={color.white} onPress={() => (sound.playing ? sound.stop() : sound.play())} />
              <Button small look="line" title="Again" onPress={() => sound.play(0)} />
            </View>
          </Card>
          <Card style={{ gap: 6 }}><T v="lead">{c.text}</T>{c.english !== c.text && <T soft>{c.english}</T>}</Card>
          {!who.me && <Button icon="mic" title="Reply in your voice" onPress={() => router.push({ pathname: '/record', params: { voice: who.id } })} />}
        </>
      )}
    </Screen>
  );
}
