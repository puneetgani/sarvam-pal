import * as Haptics from 'expo-haptics';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/Icon';
import { color } from '@/lib/theme';

const places = [
  ['/', 'Home', 'home'], ['/chat', 'Family chat', 'chat'], ['/needs', 'Shop', 'bag'], ['/family', 'Family', 'family'],
] as const satisfies readonly (readonly [string, string, IconName])[];

/** Home has the big button in the middle of the page, so its bar leaves the small one out. */
export function BottomBar() {
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardWillShow', () => setTyping(true)), Keyboard.addListener('keyboardDidShow', () => setTyping(true)),
      Keyboard.addListener('keyboardWillHide', () => setTyping(false)), Keyboard.addListener('keyboardDidHide', () => setTyping(false)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  if (typing) return null;

  // Home stays at the bottom of the pile, so Back always leads there.
  const go = (href: (typeof places)[number][0]) => {
    if (href === path) return;
    if (path === '/') router.push(href);
    else router.dismissTo(href);
  };
  const talk = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    router.push('/talk');
  };
  const tabs = places.map(([href, title, icon]) => {
    const here = path === href;
    const tone = here ? color.coralDeep : color.soft;
    return (
      <Pressable key={href} accessibilityRole="tab" accessibilityLabel={title} accessibilityState={{ selected: here }} onPress={() => go(href)} style={({ pressed }) => [b.tab, pressed && { opacity: 0.6 }]}>
        <Icon name={icon} size={25} tone={tone} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.15} style={{ fontFamily: here ? 'Urbanist-Bold' : 'Urbanist-SemiBold', fontSize: 13, lineHeight: 16, color: tone }}>{title}</Text>
      </Pressable>
    );
  });
  if (path !== '/') {
    tabs.splice(2, 0, (
      <Pressable key="talk" accessibilityRole="button" accessibilityLabel="Talk to Pal" onPress={talk} style={({ pressed }) => [b.mic, pressed && { transform: [{ scale: 0.95 }] }]}>
        <Icon name="mic" size={32} tone={color.white} />
      </Pressable>
    ));
  }
  return <View accessibilityRole="tablist" style={[b.bar, { paddingBottom: Math.max(insets.bottom - 10, 10) }]}>{tabs}</View>;
}

const b = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 8, backgroundColor: color.white, borderTopLeftRadius: 26, borderTopRightRadius: 26,
    shadowColor: color.ink, shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: -4 }, elevation: 12,
  },
  tab: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 52, height: 56, alignItems: 'center', justifyContent: 'center', gap: 3 },
  mic: {
    width: 72, height: 72, marginTop: -30, borderRadius: 36, borderWidth: 5, borderColor: color.white, backgroundColor: color.coral, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#782824', shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 6 }, elevation: 6,
  },
});
