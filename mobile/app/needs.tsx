import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Badge, Face, Picture, pictureFor } from '@/components/Picture';
import { Button, Card, Heading, Item, Note, OrSay, Pair, Problem, RoundButton, s, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, type Tint, tint } from '@/lib/theme';
import type { Need, Order } from '@/lib/types';
import { both, capital } from '@/lib/words';

const tints: Tint[] = ['yellow', 'blue', 'lavender', 'pink', 'green'];
const called = (n: Need) => [capital(n.item), n.quantity].filter(Boolean).join(', ');

export default function Needs() {
  const router = useRouter();
  const needs = useData<Need[]>('/needs', 5000);
  const { people, find, me } = useFamily();
  const asked = people.filter((p) => !p.me && p.has_phone && p.call_time).map((p) => p.name);
  const { busy, problem, run } = useAction();
  const all = needs.data ?? [];
  const open = all.filter((n) => n.status === 'open');
  const taken = all.filter((n) => n.status === 'claimed');
  const orders = useData<Order[]>('/orders');
  const going = orders.data?.filter((o) => o.status === 'sent' || o.status === 'out') ?? [];
  const nameOf = (id: string | null) => (id === me?.id ? 'You' : find(id)?.name ?? 'Someone');
  const forWhom = (n: Need) => (n.for_id === me?.id ? 'For you' : `For ${find(n.for_id)?.name ?? 'the family'}`);

  const change = (n: Need, status: Need['status']) => run(n.id, async () => { needs.replace(await api.patch(`/needs/${n.id}`, { status })); });
  return (
    <Screen title="Shop" detail="Everything the family needs" right={<RoundButton icon="plus" label="Add something" onPress={() => router.push('/need/add')} />} {...needs} onRefresh={needs.refresh}>
      <Problem text={problem} />
      <View style={s.wrap}>
        {([['/shop/usuals', 'Usuals'], ['/shop/monthly', 'Monthly'], ['/shop/spending', 'Spending']] as const).map(([href, name]) => <Pressable key={href} accessibilityRole="button" onPress={() => router.push(href)} style={({ pressed }) => [s.choice, pressed && s.pressed]}><T v="label">{name}</T></Pressable>)}
      </View>
      {needs.data && !open.length && !taken.length && (
        <View style={{ alignItems: 'center', gap: 14, paddingVertical: 26 }}>
          <View style={{ width: 190, height: 190, borderRadius: 95, backgroundColor: tint.yellow, alignItems: 'center', justifyContent: 'center' }}><Picture name="groceries" width={122} /></View>
          <T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 38 }}>Nothing needed today</T>
          <T soft center style={{ fontSize: 18 }}>{asked.length ? `Pal will ask ${both(asked)} again on their next call.` : 'Whatever anyone runs out of shows here.'}</T>
        </View>
      )}
      {needs.data && !open.length && !taken.length && <Button icon="plus" title="Add something" onPress={() => router.push('/need/add')} />}
      {open.length > 0 && <Heading>Who can get this?</Heading>}
      {open.map((n, i) => (
        <Card key={n.id} tint={tints[i % tints.length]} style={{ paddingVertical: 14 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${called(n)}. ${forWhom(n)}. More`} onPress={() => router.push({ pathname: '/need/[id]', params: { id: n.id } })}>
            <Item onTint left={<Badge name={pictureFor(n.item)} />} title={called(n)} detail={n.added_by === n.for_id || n.for_id === me?.id ? forWhom(n) : `${forWhom(n)}, added by ${nameOf(n.added_by) === 'You' ? 'you' : nameOf(n.added_by)}`} right={<Icon name="more" />} />
          </Pressable>
          <Pair>
            <Button small title="I’ll get it" label={`I’ll get ${n.item}`} busy={busy === n.id} onPress={() => change(n, 'claimed')} />
            <Button small look="white" title="Send to a shop" label={`Send ${n.item} to a shop`} onPress={() => router.push({ pathname: '/basket', params: { only: n.id } })} />
          </Pair>
        </Card>
      ))}
      {open.length > 0 && <Button look="line" title="Send the list to a shop" onPress={() => router.push('/basket')} />}

      {going.map((o) => <Note key={o.id} tint="green" art="groceries" title={o.placed_by === me?.id ? 'Your shop list is on its way' : `${nameOf(o.placed_by)} sent a list to a shop`} detail={o.items.map((x) => capital(x.item)).join(', ')} onPress={() => router.push({ pathname: '/order/[id]', params: { id: o.id } })} />)}
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>{taken.length > 0 && <Heading>Someone’s on it</Heading>}</View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/past-needs')} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}><T v="label" tone={color.teal} style={{ textDecorationLine: 'underline' }}>Sorted already</T></Pressable>
      </View>
      {taken.length > 0 && (
        <Card style={{ paddingVertical: 2, gap: 0 }}>
          {taken.map((n, i) => {
            const by = find(n.claimed_by);
            return (
              <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`${called(n)}. ${nameOf(n.claimed_by)}. More`} onPress={() => router.push({ pathname: '/need/[id]', params: { id: n.id } })} style={[s.row, { minHeight: 58, gap: 10 }, i < taken.length - 1 && s.ruled]}>
                <Badge name={pictureFor(n.item)} size={40} fill={tint[tints[(i + 3) % tints.length]]} />
                <T v="strong" style={{ flex: 1 }}>{called(n)}</T>
                {by && <Face name={by.name} picture={by.picture} color={by.color} size={30} />}
                <T v="label" soft>{nameOf(n.claimed_by)}</T>
              </Pressable>
            );
          })}
        </Card>
      )}
      <OrSay>{open.length ? 'Or say “Pal, we need sugar at home.”' : 'Or say “Pal, we’re out of coffee.”'}</OrSay>
    </Screen>
  );
}
