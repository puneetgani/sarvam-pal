import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Button, Card, Holder, Item, Note, OrSay, Rows, s, Screen, T } from '@/components/ui';
import { color, tint } from '@/lib/theme';

const answers = [
  { icon: 'mic', fill: tint.pink, title: 'How do I talk to Pal?', words: 'Tap the red button at the bottom and speak, in any language you like. Tap it again to end. Pal says what it is about to do, and waits for your yes.' },
  { art: 'keypad', fill: tint.blue, title: 'What do my parents need?', detail: 'Only a phone that rings', words: 'No app and no internet. Add their number under Family. On the first call Pal says who it is and asks if they want these calls. If they say no, it never rings them again.' },
  { icon: 'lock', fill: tint.lavender, title: 'Who can hear my calls?', words: 'Nobody. Afterwards there is a short note, and only people you choose under What Pal may share can read it. Secrets are left out of it.' },
  { art: 'wallet', fill: tint.green, title: 'Can Pal spend my money?', detail: 'Only on phone calls you agree to', words: 'Pal can’t book or pay for anything. Phone calls cost money, so it asks before each one you start, and you can set a monthly limit under Settings.' },
] as const;

export default function Help() {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Screen title="Help" detail="Ask Pal, or pick one">
      <Card style={{ paddingVertical: 4, gap: 0 }}>
        {answers.map((a, i) => (
          <View key={a.title} style={i < answers.length - 1 && s.ruled}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === a.title }} accessibilityLabel={a.title} onPress={() => setOpen(open === a.title ? null : a.title)} style={s.listRow}>
              <Item left={<Holder icon={'icon' in a ? a.icon : undefined} art={'art' in a ? a.art : undefined} fill={a.fill} />} title={a.title} detail={'detail' in a ? a.detail : undefined} right={<Icon name={open === a.title ? 'down' : 'next'} size={20} />} />
            </Pressable>
            {open === a.title && <T style={{ paddingLeft: 60, paddingBottom: 14 }}>{a.words}</T>}
          </View>
        ))}
      </Card>
      <Rows items={[
        { key: 'number', title: 'Which number does Pal ring from?', detail: 'Save it on their phone', left: <Holder icon="phone" fill={tint.yellow} />, onPress: () => router.push('/pal-number') },
        { key: 'easier', title: 'Can I make text bigger?', detail: 'And slow Pal’s voice down', left: <Holder icon="hear" fill={tint.blue} />, onPress: () => router.push('/easier') },
      ]} />
      <Note tint="pink" icon="phone" title="Someone hurt?" detail="Tell Pal “I need help” on any call. It shows at once to the people you chose. For an ambulance, ring 112." onPress={() => router.push('/sharing')} />
      <Button look="line" icon="mic" title="Ask Pal" onPress={() => router.push('/talk')} />
      <Button look="white" style={{ backgroundColor: 'transparent' }} tone={color.coralDeep} title="Leave this family" onPress={() => router.push('/leave')} />
      <OrSay>Or say “Pal, what can you do?”</OrSay>
    </Screen>
  );
}
