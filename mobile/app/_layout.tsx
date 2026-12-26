import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { canTalk } from '@/lib/live';
import { color } from '@/lib/theme';

// Loaded only when it can run: importing LiveKit in Expo Go stops the app.
const ConnectionProvider: React.ComponentType<React.PropsWithChildren> = canTalk ? require('@/hooks/useConnection').ConnectionProvider : React.Fragment;

const fontFiles = {
  'Urbanist-Medium': require('@/assets/fonts/Urbanist-Medium.ttf'),
  'Urbanist-SemiBold': require('@/assets/fonts/Urbanist-SemiBold.ttf'),
  'Urbanist-Bold': require('@/assets/fonts/Urbanist-Bold.ttf'),
  'Urbanist-ExtraBold': require('@/assets/fonts/Urbanist-ExtraBold.ttf'),
  'AnekKannada-Medium': require('@/assets/fonts/AnekKannada-Medium.ttf'),
  'AnekKannada-SemiBold': require('@/assets/fonts/AnekKannada-SemiBold.ttf'),
  'AnekKannada-Bold': require('@/assets/fonts/AnekKannada-Bold.ttf'),
  'AnekDevanagari-Medium': require('@/assets/fonts/AnekDevanagari-Medium.ttf'),
  'AnekDevanagari-SemiBold': require('@/assets/fonts/AnekDevanagari-SemiBold.ttf'),
  'AnekDevanagari-Bold': require('@/assets/fonts/AnekDevanagari-Bold.ttf'),
};

SplashScreen.preventAutoHideAsync();

const more = [
  'news', 'urgent/[id]', 'past-calls', 'calling/[id]', 'send', 'request/[id]', 'record', 'message/[id]', 'chat-people',
  'family/calls/[id]', 'family/waiting/[id]', 'family/who', 'edit-me',
  'need/add', 'need/[id]', 'basket-pay', 'order/[id]', 'past-needs', 'goal/new', 'goal/[id]', 'goal/cheer/[id]',
  'month', 'event/add', 'event/[id]', 'clash', 'ride/[id]', 'trains/[id]',
  'health/people', 'health/medicines', 'health/add', 'health/missed', 'health/scan', 'zepto', 'document/check/[id]', 'document/ask/[id]', 'document/plan/[id]', 'visit/[id]',
  'memory/[id]', 'settings', 'ask-first', 'your-data', 'help',
];

function Screens() {
  const { ready, signedIn } = useAuth();
  const [fonts, fontError] = useFonts(fontFiles);
  const loaded = ready && (fonts || !!fontError);

  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
  if (!loaded) return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.page } }}>
      <Stack.Protected guard={!signedIn}><Stack.Screen name="welcome" /></Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="index" />
        <Stack.Screen name="talk" options={{ animation: 'fade', gestureEnabled: false }} />
        <Stack.Screen name="call/[id]" />
        <Stack.Screen name="family/index" />
        <Stack.Screen name="family/invite" />
        <Stack.Screen name="family/[id]" />
        <Stack.Screen name="sharing" />
        <Stack.Screen name="chat" />
        <Stack.Screen name="needs" />
        <Stack.Screen name="basket" />
        <Stack.Screen name="goals" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="health/index" />
        <Stack.Screen name="document/[id]" />
        <Stack.Screen name="memory/index" />
        {more.map((name) => <Stack.Screen key={name} name={name} />)}
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ConnectionProvider>
        <Screens />
        <StatusBar style="dark" />
      </ConnectionProvider>
    </AuthProvider>
  );
}
