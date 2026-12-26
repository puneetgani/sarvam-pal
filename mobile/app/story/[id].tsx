import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, View } from 'react-native';

import { Face } from '@/components/Picture';
import { SoundLine } from '@/components/Sound';
import { Button, Card, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useSound } from '@/hooks/useSound';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Clip } from '@/lib/types';

export default function StoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const clip = useData<Clip>(`/clips/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const sound = useSound(`/clips/${id}/sound`);
  const c = clip.data;
  const who = find(c?.person_id);
  const share = (viewers: string[]) => run('share', async () => { await api.patch(`/clips/${id}`, { viewers }); await clip.load(); });
  const remove = () => Alert.alert('Delete this story?', 'It goes away for everyone.', [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run('delete', async () => { await api.delete(`/clips/${id}`); router.back(); }) }]);
  return (
    <Screen bar={false} tone={tint[who?.color ?? 'pink']} {...clip} onRefresh={clip.refresh}>
      {c && who && (
        <>
          <View style={{ alignItems: 'center', gap: 14 }}><Face name={who.name} picture={who.picture} color={who.color} size={132} ring={6} /><T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 39 }}>{c.title}</T></View>
          <Card><SoundLine at={sound.at} length={sound.length || c.seconds} /></Card>
          <Card style={{ gap: 6 }}><T v="lead">{c.text}</T>{c.english !== c.text && <T soft>{c.english}</T>}</Card>
          <Problem text={problem} />
          <Pair>
            <Button icon={sound.playing ? 'stop' : 'play'} title={sound.playing ? 'Stop' : 'Play'} onPress={() => (sound.playing ? sound.stop() : sound.play())} />
            {c.mine ? <Button look="white" title={c.viewers.length ? 'Keep it to myself' : 'Share with family'} busy={busy === 'share'} onPress={() => share(c.viewers.length ? [] : ['*'])} /> : <Button look="white" title="Talk about it" onPress={() => router.push({ pathname: '/chat', params: { say: `I just heard “${c.title}”. ` } })} />}
          </Pair>
          <T v="small" tone={color.softOnTint} center>{c.recorded ? `This is ${who.me ? 'your' : `${who.name}’s`} own voice.` : `Pal reads ${who.me ? 'your' : `${who.name}’s`} words. The sound of a call is never kept.`} {c.mine ? (c.viewers.length ? 'Your family can hear it.' : 'Only you can hear it.') : `${who.name} said yes to sharing it.`}</T>
          {c.mine && <Button look="white" tone={color.coralDeep} style={{ backgroundColor: 'transparent' }} title="Delete this story" onPress={remove} />}
        </>
      )}
    </Screen>
  );
}
