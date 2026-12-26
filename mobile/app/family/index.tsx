import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Card, Holder, Item, OrSay, RoundButton, Rows, s, Screen } from '@/components/ui';
import { useFamily } from '@/hooks/useData';
import { languageName } from '@/lib/languages';
import { color, tint } from '@/lib/theme';
import type { Person } from '@/lib/types';
import { clockOf } from '@/lib/when';
import { both } from '@/lib/words';

function status(p: Person) {
  if (p.has_phone && p.call_time) return `Call time ${clockOf(p.call_time)}${p.call_days === 'sunday' ? ' on Sundays' : p.call_days === 'some' ? ' three days a week' : ''}, in ${languageName(p.language)}`;
  if (p.joined) return `Uses the app in ${languageName(p.language)}`;
  return p.has_phone ? `Phone calls in ${languageName(p.language)}` : 'Invited. Not joined yet.';
}

export default function FamilyScreen() {
  const router = useRouter();
  const family = useFamily();
  const places = [...new Set(family.people.map((p) => p.place).filter(Boolean))];
  return (
    <Screen title={family.data?.name ?? 'Our family'} detail={both(places)} right={<RoundButton icon="family" label="Who’s who" onPress={() => router.push('/who')} />} {...family} onRefresh={family.refresh}>
      <Card style={{ paddingVertical: 6, gap: 0 }}>
        {family.people.map((p, i) => {
          const name = [p.me ? 'You' : p.name, p.place].filter(Boolean).join(', ');
          return (
            <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${name}. ${status(p)}`} onPress={() => router.push({ pathname: '/family/[id]', params: { id: p.id } })} style={({ pressed }) => [s.listRow, i < family.people.length - 1 && s.ruled, pressed && { opacity: 0.6 }]}>
              <Item big left={<Face name={p.name} picture={p.picture} color={p.color} />} title={name} detail={status(p)} right={<Icon name="next" size={20} tone={color.off} />} />
            </Pressable>
          );
        })}
      </Card>
      <Card tint="lavender" label="What Pal may share. Everyone chooses their own" onPress={() => router.push('/sharing')}>
        <Item big onTint left={<View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="lock" /></View>}
          title="What Pal may share" detail="Everyone chooses their own" right={<Icon name="next" size={20} />} />
      </Card>
      <Rows items={[{ key: 'calls', title: 'Past calls', detail: 'What was said, and what was needed', left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push('/past-calls') }]} />
      <Button icon="plus" title="Invite someone" onPress={() => router.push('/family/invite')} />
      <OrSay>Or say “Pal, tell everyone I’m on my way.”</OrSay>
    </Screen>
  );
}
