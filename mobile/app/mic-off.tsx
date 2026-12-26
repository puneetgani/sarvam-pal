import { AudioModule } from 'expo-audio';
import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { AppState, Linking, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Numbered, Screen, T } from '@/components/ui';
import { color } from '@/lib/theme';

export default function MicOff() {
  const router = useRouter();
  // Back from the settings with it turned on: carry on without another tap.
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (s) => { if (s === 'active' && (await AudioModule.getRecordingPermissionsAsync()).granted) router.replace('/talk'); });
    return () => sub.remove();
  }, [router]);
  return (
    <Screen bar={false} tone={color.blush}>
      <View style={{ alignItems: 'center', gap: 14, paddingTop: 20 }}>
        <View style={{ width: 176, height: 176, borderRadius: 88, borderWidth: 4, borderStyle: 'dashed', borderColor: color.off, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="mic" size={78} tone={color.off} /></View>
        <T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 39 }}>Pal can’t hear you</T>
        <T soft center style={{ fontSize: 18 }}>The microphone is turned off for Pal on this phone.</T>
      </View>
      <Numbered steps={['Open your phone’s settings', 'Find Pal, then Microphone', 'Turn it on and come back']} />
      <Button title="Open phone settings" onPress={() => Linking.openSettings()} />
      <Button look="white" title="Type to Pal instead" onPress={() => router.replace('/chat')} />
    </Screen>
  );
}
