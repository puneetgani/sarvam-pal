import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Image, Platform, Pressable, Share, useWindowDimensions, View } from 'react-native';

import { Button, Card, Empty, Heading, Holder, Item, Problem, Screen, T, Tick } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { API, authHeaders } from '@/lib/api';
import { color } from '@/lib/theme';
import { daysAway, monthName, shortDay } from '@/lib/when';

type Photo = { id: string; sender_id: string; text: string; created_at: string };

export default function Album() {
  const router = useRouter();
  const photos = useData<Photo[]>('/chat/photos');
  const { find } = useFamily();
  const { width } = useWindowDimensions();
  const { busy, problem, run } = useAction();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [at, setAt] = useState(0);
  const groups = new Map<string, Photo[]>();
  for (const p of photos.data ?? []) { const g = daysAway(p.created_at) > -7 ? 'This week' : monthName(new Date(p.created_at)); groups.set(g, [...(groups.get(g) ?? []), p]); }
  const across = Math.min(width, 620) - 36;
  // The phone's share sheet takes one photo at a time from here, so go through them one by one.
  const share = () => run('share', async () => {
    const id = chosen![at];
    const file = new File(Paths.cache, `family-photo-${at + 1}.jpg`);
    if (file.exists) file.delete();
    await File.downloadFileAsync(`${API}/chat/${id}/photo`, file, { headers: authHeaders() });
    try { await Share.share({ url: file.uri }); } finally { if (file.exists) file.delete(); }
    if (at + 1 < chosen!.length) setAt(at + 1); else { setChosen(null); setAt(0); }
  });
  const tap = (p: Photo) => { if (!chosen) { router.push({ pathname: '/message/[id]', params: { id: p.id } }); return; } setAt(0); setChosen(chosen.includes(p.id) ? chosen.filter((x) => x !== p.id) : [...chosen, p.id]); };
  return (
    <Screen title="Family photos" detail="Everything sent in the chat" {...photos} onRefresh={photos.refresh}>
      {!photos.data?.length && <Empty title="No photos yet" detail="Photos anyone sends in the family chat are kept here." />}
      {[...groups].map(([name, list], g) => {
        const per = g === 0 && list.length < 5 ? 2 : 3;
        const size = (across - (per - 1) * 10) / per;
        return (
          <React.Fragment key={name}>
            <Heading>{name}</Heading>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {list.map((p) => (
                <Pressable key={p.id} accessibilityRole={chosen ? 'checkbox' : 'imagebutton'} accessibilityState={chosen ? { checked: chosen.includes(p.id) } : undefined} accessibilityLabel={`Photo from ${find(p.sender_id)?.name ?? 'someone'}, ${shortDay(p.created_at)}. ${p.text}`} onPress={() => tap(p)}>
                  <Image source={{ uri: `${API}/chat/${p.id}/photo`, headers: authHeaders() }} style={{ width: size, height: size * 0.92, borderRadius: 16, backgroundColor: color.rule }} />
                  {chosen && <View style={{ position: 'absolute', right: 8, top: 8 }}><Tick on={chosen.includes(p.id)} /></View>}
                </Pressable>
              ))}
            </View>
          </React.Fragment>
        );
      })}
      {Platform.OS === 'ios' && !!photos.data?.length && (
        <Card tint="pink">
          <Item onTint left={<Holder icon="family" />} title="Print a few for someone at home?" detail="Pick them, then print or send them from your phone. Pal can’t post an album." />
          {!chosen ? <Button small look="white" title="Choose photos" onPress={() => setChosen([])} style={{ alignSelf: 'flex-start' }} /> : (
            <View style={{ flexDirection: 'row', gap: 10 }}><Button small title={!chosen.length ? 'Tap some photos' : chosen.length === 1 ? 'Print or send it' : `Print or send ${at + 1} of ${chosen.length}`} busy={busy === 'share'} disabled={!chosen.length} onPress={share} /><Button small look="white" title="Cancel" onPress={() => { setChosen(null); setAt(0); }} /></View>
          )}
        </Card>
      )}
      <Problem text={problem} />
      <T v="small" soft center>Only your family can see these.</T>
    </Screen>
  );
}
