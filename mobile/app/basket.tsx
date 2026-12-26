import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Badge, Face, pictureFor } from '@/components/Picture';
import { Button, Card, Empty, Field, Holder, Item, Note, Problem, s, Screen, T, Tick } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, type Tint, tint } from '@/lib/theme';
import type { Address, Need, Order } from '@/lib/types';
import { shortDay, slotWords } from '@/lib/when';
import { capital } from '@/lib/words';

const tints: Tint[] = ['yellow', 'green', 'blue', 'lavender'];

/** The list, ready to send to a shop the family already uses. Pal has no shop or payment of its own. */
export default function Basket() {
  const { person, only, pay = 'me', split, address, day = '', time = '', door = '' } = useLocalSearchParams<{ person?: string; only?: string; pay?: Order['pay']; split?: string; address?: string; day?: string; time?: string; door?: string }>();
  const router = useRouter();
  const needs = useData<Need[]>('/needs');
  const places = useData<Address[]>('/addresses');
  const { people, find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [left, setLeft] = useState<string[] | null>(null);
  const [changing, setChanging] = useState(false);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const all = needs.data?.filter((n) => n.status === 'open' && pictureFor(n.item) !== 'car') ?? [];
  const forId = person || all.find((n) => n.id === only)?.for_id;
  const items = forId ? all.filter((n) => n.for_id === forId) : all;
  const off = left ?? (only ? items.filter((n) => n.id !== only).map((n) => n.id) : []);
  const going = items.filter((n) => !off.includes(n.id));
  const who = find(forId ?? going[0]?.for_id);
  const amount = (n: Need) => amounts[n.id] ?? n.quantity;
  const paying = pay === 'split' ? `You and ${find(split)?.name ?? 'someone'} share the bill` : pay === 'door' ? `${who?.me ? 'You pay' : `${who?.name ?? 'They'} pay`} at the door` : 'You pay the shop';

  const where = places.data?.find((a) => a.id === address) ?? places.data?.find((a) => a.person_id === who?.id) ?? places.data?.find((a) => !!who?.place && people.some((p) => p.id === a.person_id && p.place === who.place));
  const note = door || where?.note || '';
  const saveAmounts = async () => { for (const n of items) if (amounts[n.id] !== undefined && amounts[n.id] !== n.quantity) await api.patch(`/needs/${n.id}`, { quantity: amounts[n.id] }); };
  const place = (tell: boolean) => run('place', async () => {
    const o = await api.post<Order>('/orders', { for_id: who!.id, need_ids: going.map((n) => n.id), pay, split_with: pay === 'split' ? split : null, tell, address_id: where?.id ?? null, slot_day: day, slot_time: time, door_note: note });
    router.replace({ pathname: '/order/[id]', params: { id: o.id } });
  });
  const send = () => run('send', async () => {
    await saveAmounts();
    const lines = going.map((n) => `• ${[capital(n.item), amount(n)].filter(Boolean).join(', ')}`).join('\n');
    const r = await Share.share({ message: `Hello, please keep these ready${who?.place ? ` for ${who.place}` : ''}:\n${lines}${where ? `\nDeliver to: ${where.text}` : ''}${day ? `\nIf you can, ${slotWords(day, time).toLowerCase()} (${shortDay(day)}).` : ''}${where && note ? `\n${note}` : ''}${pay === 'door' ? '\nWe will pay at the door.' : ''}\nPlease tell me the total.` });
    if (r.action === Share.dismissedAction) return;
    Alert.alert('Did you send it?', who?.me ? 'Then these are marked as yours to get.' : `Then these are marked as yours to get. Pal can tell ${who?.name} to expect a delivery.`, [
      ...(who?.me ? [{ text: 'Yes, it’s sent', onPress: () => place(false) }] : [{ text: `Yes, and tell ${who?.name}`, onPress: () => place(true) }, { text: 'Yes, don’t tell them', onPress: () => place(false) }]),
      { text: 'Not yet', style: 'cancel' as const },
    ]);
  });

  return (
    <Screen title={changing ? 'Change the basket' : who && !who.me ? `${who.name}’s basket` : 'Your basket'} detail={who?.place ? `To ${who.place}` : 'What goes to the shop'} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...needs} onRefresh={needs.refresh}>
      {!items.length && <Empty title="Nothing to send" detail="Things in Shop that no one has picked up show here." />}
      {items.length > 0 && (
        <>
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {items.map((n, i) => {
              const on = !off.includes(n.id);
              const left1 = <Badge name={pictureFor(n.item)} size={48} fill={tint[tints[i % tints.length]]} />;
              if (changing) {
                return (
                  <View key={n.id} style={[{ paddingVertical: 12, gap: 10 }, i < items.length - 1 && s.ruled]}>
                    <Item left={left1} title={capital(n.item)} />
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingLeft: 60 }}><View style={{ flex: 1 }}><Field label="How much?" value={amount(n)} onChangeText={(v) => setAmounts({ ...amounts, [n.id]: v })} placeholder="1 kg" /></View><Button small look="white" tone={color.coralDeep} title={on ? 'Leave out' : 'Put back'} onPress={() => setLeft(on ? [...off, n.id] : off.filter((x) => x !== n.id))} /></View>
                  </View>
                );
              }
              return (
                <Pressable key={n.id} accessibilityRole="checkbox" accessibilityLabel={capital(n.item)} accessibilityState={{ checked: on }} onPress={() => setLeft(on ? [...off, n.id] : off.filter((x) => x !== n.id))} style={[s.listRow, i < items.length - 1 && s.ruled]}>
                  <Item left={left1} title={capital(n.item)} detail={[amount(n), n.for_id === me?.id ? 'for you' : `for ${find(n.for_id)?.name ?? 'the family'}`].filter(Boolean).join(', ')} right={<Tick on={on} size={32} />} />
                </Pressable>
              );
            })}
          </Card>
          <Problem text={problem} />
          {changing ? (
            <>
              <Button look="line" icon="plus" title="Add something else" onPress={() => router.push('/need/add')} />
              <Button title="Back to the basket" busy={busy === 'save'} onPress={() => run('save', async () => { await saveAmounts(); await needs.load(); setChanging(false); })} />
            </>
          ) : (
            <>
              <Note tint="green" art="groceries" title="Your shop tells you the price" detail="Send this to a shop you know, on WhatsApp or as a message. You agree the price with them." />
              <Card label={`${paying}. Change`} onPress={() => router.push({ pathname: '/basket-pay', params: { pay, split: split ?? '', for: who?.id ?? '' } })}><Item left={<Holder art="wallet" fill={tint.green} />} title={paying} detail="Tap to change" /></Card>
              <Card label="Where it goes. Change" onPress={() => router.push({ pathname: '/shop/address', params: { for: who?.id ?? '', address: where?.id ?? '', day, time, door: note, pay, split: split ?? '' } })}><Item left={<Holder art="house" fill={tint.blue} />} title={where ? `To ${where.label}` : 'Where should it go?'} detail={[where?.text, slotWords(day, time)].filter(Boolean).join('. ') || 'Add an address for the shop'} right={<Icon name="next" size={20} />} /></Card>
              <T v="said" soft center>Pal has not bought anything.</T>
              <Button title={going.length === 1 ? 'Send 1 thing to a shop' : `Send ${going.length} things to a shop`} busy={busy === 'send' || busy === 'place'} disabled={!going.length} onPress={send} />
              <Button look="line" title="Change something" onPress={() => setChanging(true)} />
            </>
          )}
        </>
      )}
    </Screen>
  );
}
