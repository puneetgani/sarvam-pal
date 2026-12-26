import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable } from 'react-native';

import { Button, Choices, Holder, Item, Note, s, Screen } from '@/components/ui';
import { useFamily } from '@/hooks/useData';
import { color, tint } from '@/lib/theme';
import type { Order } from '@/lib/types';

export default function HowToPay() {
  const params = useLocalSearchParams<{ pay?: Order['pay']; split?: string; for?: string }>();
  const router = useRouter();
  const { people, find } = useFamily();
  const [pay, setPay] = useState<Order['pay']>(params.pay ?? 'me');
  const others = people.filter((p) => !p.me && p.joined);
  const [split, setSplit] = useState(params.split || '');
  const who = find(params.for);
  const row = (key: Order['pay'], left: React.ReactNode, title: string, detail: string) => (
    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: pay === key }} accessibilityLabel={`${title}. ${detail}`} onPress={() => setPay(key)} style={({ pressed }) => [s.card, { backgroundColor: color.white, borderWidth: 2.5, borderColor: pay === key ? color.teal : color.white }, pressed && s.pressed]}>
      <Item left={left} title={title} detail={detail} />
    </Pressable>
  );
  return (
    <Screen title="How to pay" detail="You pay the shop. Pal never does.">
      {row('me', <Holder art="wallet" fill={tint.green} />, 'You pay the shop', 'By UPI or however you both like')}
      {others.length > 0 && row('split', <Holder icon="family" fill={tint.lavender} />, 'Share the bill', 'Pal works out each half once you add the total')}
      {pay === 'split' && <Choices label="With whom?" options={others.map((p) => [p.id, p.name] as const)} value={split} onChange={setSplit} />}
      {row('door', <Holder art="groceries" fill={tint.yellow} />, 'Pay at the door', `${who && !who.me ? who.name : 'You'} ${who && !who.me ? 'pays' : 'pay'} when it comes. The shop is told.`)}
      <Note tint="lavender" icon="lock" title="Pal never sees your PIN" detail="It has no way to pay, and never asks for card or bank details." />
      <Button title="Use this" disabled={pay === 'split' && !split} onPress={() => router.dismissTo({ pathname: '/basket', params: { pay, split } })} />
    </Screen>
  );
}
