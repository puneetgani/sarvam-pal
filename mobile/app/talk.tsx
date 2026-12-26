import { useRouter } from 'expo-router';
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Header, s, T } from '@/components/ui';
import { canTalk } from '@/lib/live';

// Loaded only when it can run: importing LiveKit in Expo Go stops the app.
const LiveTalk: React.ComponentType | null = canTalk ? require('@/components/LiveTalk').default : null;

export default function Talk() {
  return LiveTalk ? <LiveTalk /> : <NoTalk />;
}

function NoTalk() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screen, { paddingTop: insets.top }]}>
      <Header title="Talking needs the full app" detail="You have Pal open in Expo Go" />
      <ScrollView contentContainerStyle={[s.content, { gap: 12, paddingBottom: insets.bottom + 24 }]}>
        <Card><T>Live calls with Pal don’t work in Expo Go. You can still leave the family a voice message, or write.</T></Card>
        <Button icon="mic" title="Record a message" onPress={() => router.replace('/record')} />
        <Button look="white" title="Write in the family chat" onPress={() => router.replace('/chat')} />
      </ScrollView>
    </View>
  );
}
