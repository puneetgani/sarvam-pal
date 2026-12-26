import { useRouter } from 'expo-router';
import React from 'react';

import { Button, Card, Screen, T } from '@/components/ui';
import { canTalk } from '@/lib/live';

// Loaded only when it can run: importing LiveKit in Expo Go stops the app.
const GroupCall: React.ComponentType | null = canTalk ? require('@/components/GroupCall').default : null;

export default function FamilyCall() {
  return GroupCall ? <GroupCall /> : <NoCall />;
}

function NoCall() {
  const router = useRouter();
  return (
    <Screen title="Family calls need the full app" detail="You have Pal open in Expo Go">
      <Card><T>Live calls don’t work in Expo Go. You can still leave the family a voice message, or write.</T></Card>
      <Button icon="mic" title="Record a message" onPress={() => router.replace('/record')} />
      <Button look="line" title="Write in the family chat" onPress={() => router.replace('/chat')} />
    </Screen>
  );
}
