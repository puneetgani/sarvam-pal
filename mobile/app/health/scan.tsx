import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Alert, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Picture } from '@/components/Picture';
import { Button, RoundButton, T } from '@/components/ui';
import { useAction } from '@/hooks/useData';
import { api, fileForm } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Doc } from '@/lib/types';

export default function Scan() {
  const { person, kind = 'report' } = useLocalSearchParams<{ person: string; kind?: Doc['kind'] }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { busy, problem, run } = useAction();
  const upload = (uri: string, name: string, mime: string) => run('send', async () => {
    const doc = await api.post<Doc>(`/health/${person}/documents`, fileForm(uri, name, mime, { kind }));
    router.replace({ pathname: '/document/check/[id]', params: { id: doc.id } });
  });
  const photo = async (camera: boolean) => {
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { Alert.alert('Pal needs the camera', 'Turn it on for Pal in your phone settings, or choose a photo.'); return; }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible };
    const a = (await (camera ? ImagePicker.launchCameraAsync(options).catch(() => { Alert.alert('The camera didn’t open', 'Choose a photo instead.'); return { assets: null }; }) : ImagePicker.launchImageLibraryAsync(options))).assets?.[0];
    if (a) upload(a.uri, a.fileName ?? 'scan.jpg', a.mimeType ?? 'image/jpeg');
  };
  const pdf = async () => {
    const a = (await DocumentPicker.getDocumentAsync({ type: 'application/pdf' })).assets?.[0];
    if (a) upload(a.uri, a.name, 'application/pdf');
  };
  const w = Math.min(width * 0.74, height * 0.34);
  return (
    <View style={{ flex: 1, backgroundColor: color.dark, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 18, paddingHorizontal: 18 }}>
      <StatusBar style="light" />
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <RoundButton icon="close" label="Close" onPress={() => router.back()} />
        <T v="h2" center tone={color.white} accessibilityRole="header" style={{ flex: 1, marginRight: 44 }}>{kind === 'discharge' ? 'Discharge summary' : kind === 'report' ? 'Scan a report' : 'Scan a prescription'}</T>
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 }}>
        <View style={{ width: w, height: w * 1.34, borderRadius: 22, borderWidth: 4, borderColor: color.white, backgroundColor: '#4A4853', alignItems: 'center', justifyContent: 'center' }}><Picture name={kind === 'prescription' ? 'pills' : 'report'} width={w * 0.6} /></View>
        <T v="lead" center tone={color.white} accessibilityLiveRegion="polite" style={{ maxWidth: 280 }}>{problem ?? (busy ? 'Sending it to Pal…' : kind === 'discharge' ? 'Choose the PDF, or take a photo of the page with the medicines' : 'Lay it flat, with the whole page in the photo')}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ width: 96, alignItems: 'flex-start' }}><Button small look="white" title="Photos" disabled={!!busy} onPress={() => photo(false)} /></View>
        <View style={{ padding: 5, borderRadius: 50, backgroundColor: color.white }}><RoundButton icon="camera" label="Take the photo" size={78} fill={color.coral} tone={color.white} busy={!!busy} onPress={() => photo(true)} /></View>
        <View style={{ width: 96, alignItems: 'flex-end' }}><Button small look="white" title="PDF" disabled={!!busy} onPress={pdf} /></View>
      </View>
    </View>
  );
}
