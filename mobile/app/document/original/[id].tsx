import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Image, Platform, Share, useWindowDimensions, View } from 'react-native';

import { Button, Card, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { API, authHeaders } from '@/lib/api';
import { paperName } from '@/lib/health';
import { color, tint } from '@/lib/theme';
import type { Doc } from '@/lib/types';
import { paperDate, shortDay } from '@/lib/when';
import { quiet } from '@/lib/words';

export default function OriginalReport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const doc = useData<Doc>(`/documents/${id}`);
  const { width } = useWindowDimensions();
  const { busy, problem, run } = useAction();
  const d = doc.data;
  const pages = !d ? [] : d.is_photo ? [`/documents/${id}/scan`] : Array.from({ length: d.pages }, (_, i) => `/documents/${id}/page/${i + 1}`);
  const readings = d?.result?.readings ?? [];
  // The share sheet of the phone offers printing, messages and saving to Files.
  const share = (key: string) => run(key, async () => {
    const file = new File(Paths.cache, `${paperName[d!.kind]}.${d!.is_photo ? 'jpg' : 'pdf'}`);
    if (file.exists) file.delete();
    await File.downloadFileAsync(`${API}/documents/${id}/scan`, file, { headers: authHeaders() });
    try { await Share.share({ url: file.uri }); } finally { if (file.exists) file.delete(); }
  });
  return (
    <Screen title="The original" detail={d ? [quiet(d.title) || paperName[d.kind], d.result?.date ? paperDate(d.result.date) : shortDay(d.created_at)].join(', ') : undefined} {...doc} onRefresh={doc.refresh}>
      {readings.length > 0 && (
        <Card style={{ borderRadius: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 8 }}><T v="tiny" style={{ flex: 1.5 }}>Test</T><T v="tiny" style={{ flex: 1 }}>Result</T><T v="tiny" soft style={{ flex: 1 }}>Usual</T></View>
          {readings.map((r) => <View key={r.name} accessible style={{ flexDirection: 'row', gap: 8, padding: 8, borderRadius: 8, backgroundColor: r.side ? tint.yellow : color.white }}><T v="tiny" style={{ flex: 1.5 }}>{r.name}</T><T v="tiny" style={{ flex: 1, fontFamily: 'Urbanist-Bold' }}>{r.value}</T><T v="tiny" soft style={{ flex: 1 }}>{r.usual}</T></View>)}
          {readings.some((r) => r.side) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: tint.yellow }} /><T v="small">Outside the usual on this report</T></View>}
        </Card>
      )}
      {pages.map((path, i) => <Image key={path} source={{ uri: API + path, headers: authHeaders() }} accessibilityLabel={pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : 'The scanned paper'} resizeMode="contain" style={{ width: '100%', height: Math.min(width - 36, 584) * 1.415, borderRadius: 12, backgroundColor: color.white }} />)}
      <Problem text={problem} />
      <Button title="Back to plain words" onPress={() => router.back()} />
      {Platform.OS === 'ios' && d && pages.length > 0 && <Pair><Button look="line" title="Send to doctor" busy={busy === 'send'} onPress={() => share('send')} /><Button look="line" title="Save a copy" busy={busy === 'save'} onPress={() => share('save')} /></Pair>}
    </Screen>
  );
}
