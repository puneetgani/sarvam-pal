import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Badge, Picture, pictureFor } from '@/components/Picture';
import { Button, Card, Done, Field, Item, Pair, Problem, s, Screen, Sheet, Steps, T, Tick } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Order } from '@/lib/types';
import { ago, slotWords } from '@/lib/when';
import { both, capital } from '@/lib/words';

/** A list someone sent to a shop. Pal only knows what the family tells it, so each step is a tap. */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const order = useData<Order>(`/orders/${id}`, 6000);
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [missing, setMissing] = useState<string[] | null>(null);
  const [bill, setBill] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [loved, setLoved] = useState(false);
  const o = order.data;
  const who = find(o?.for_id);
  const by = find(o?.placed_by);
  const mine = o?.placed_by === me?.id;
  const theirs = who && !who.me ? who.name : 'You';
  const step = (key: string, body: object) => run(key, async () => { order.replace(await api.patch(`/orders/${id}`, body)); setMissing(null); setBill(null); });
  const cancel = () => Alert.alert('Take this back?', 'Everything goes back on the family list. Tell the shop yourself too.', [{ text: 'Keep it', style: 'cancel' }, { text: 'Take it back', style: 'destructive', onPress: () => step('cancel', { status: 'cancelled' }) }]);
  const half = o?.bill ? Math.ceil(o.bill / 2) : 0;
  const billLine = o && (o.bill === null ? 'No total added yet' : o.pay === 'split' ? `₹${o.bill}. Half each is about ₹${half}, shared with ${find(o.split_with)?.name ?? 'someone'}.` : `₹${o.bill}`);
  const names = o ? both(o.items.map((x) => x.item)) : '';

  const sheets = (
    <>
      <Sheet title="What was missing?" open={!!missing} onClose={() => setMissing(null)}>
        {missing && o && (
          <>
            <Card style={{ paddingVertical: 4, gap: 0 }}>
              {o.items.map((x, i) => {
                const on = missing.includes(x.need_id);
                return <Pressable key={x.need_id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={x.item} onPress={() => setMissing(on ? missing.filter((m) => m !== x.need_id) : [...missing, x.need_id])} style={[s.listRow, i < o.items.length - 1 && s.ruled]}><Item left={<Badge name={pictureFor(x.item)} size={44} fill="#F9E89C" />} title={capital(x.item)} detail={x.quantity} right={<Tick on={on} />} /></Pressable>;
              })}
            </Card>
            <T v="small" soft>What was missing goes back to Shop</T>
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'missing'} onPress={() => step('missing', { status: 'arrived', missing })} />
          </>
        )}
      </Sheet>
      <Sheet title="What did it come to?" open={bill !== null} onClose={() => setBill(null)}>
        <Field label="Total on the bill, in rupees" value={bill ?? ''} onChangeText={(t) => setBill(t.replace(/\D/g, '').slice(0, 7))} keyboardType="number-pad" autoFocus />
        {o && o.items.length > 0 && <T v="label">What was each one? You can leave these out.</T>}
        {o?.items.map((x) => <Field key={x.need_id} label={[capital(x.item), x.quantity].filter(Boolean).join(', ')} value={prices[x.need_id] ?? ''} onChangeText={(t) => setPrices({ ...prices, [x.need_id]: t.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" placeholder="₹" />)}
        <T v="small" soft>Prices show under Usuals and Monthly. The total goes in What we spent.</T>
        <Problem text={problem} />
        <Button title="Save" busy={busy === 'bill'} disabled={!bill} onPress={() => step('bill', { bill: Number(bill), prices: Object.fromEntries(Object.entries(prices).filter(([, v]) => v).map(([k, v]) => [k, Number(v)])) })} />
      </Sheet>
    </>
  );
  if (o?.status === 'arrived') {
    return (
      <Screen tone={color.blush} {...order} onRefresh={order.refresh}>
        <View style={{ alignItems: 'center', gap: 10 }}>
          <Picture name="celebrate" width={330} height={226} />
          <T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 38 }}>{o.items.length === 1 ? `The ${names} arrived` : 'It all arrived'}</T>
          <T soft center style={{ fontSize: 18 }}>{o.items.length > 1 ? `${capital(names)}. ` : ''}{o.arrived_at ? ago(o.arrived_at) : ''}</T>
        </View>
        <Card label={billLine ?? ''} onPress={() => setBill(String(o.bill ?? ''))}><Item left={<Badge name="wallet" size={48} fill="#CFE8D0" />} title={billLine ?? ''} detail="Tap to add or change the total" /></Card>
        <Problem text={problem} />
        {loved ? <Done title={`Pal will tell ${theirs}`} /> : theirs !== 'You' && <Button title={`Send ${theirs} some love`} busy={busy === 'love'} onPress={() => run('love', async () => { await api.post('/messages', { to: [o.for_id], text: 'Glad it reached you. Lots of love!' }); setLoved(true); })} />}
        <Button look="white" title="Done" onPress={() => router.dismissTo('/needs')} />
        <Button look="white" tone={color.coralDeep} style={{ backgroundColor: 'transparent' }} title="Something was wrong" onPress={() => router.push({ pathname: '/order/wrong/[id]', params: { id } })} />
        {sheets}
      </Screen>
    );
  }
  return (
    <Screen title={o?.status === 'cancelled' ? 'Taken back' : 'It’s with the shop'} detail={o ? capital(names) : undefined} right={<Badge name="groceries" fill="#CFE8D0" />} {...order} onRefresh={order.refresh}>
      {o?.status === 'cancelled' && <><T v="lead">Everything went back on the family list.</T><Button title="See the list" onPress={() => router.dismissTo('/needs')} /></>}
      {o && o.status !== 'cancelled' && (
        <>
          <Steps steps={[
            { title: mine ? 'You sent the list' : `${by?.name ?? 'Someone'} sent the list`, detail: ago(o.created_at), done: true },
            { title: `Pal tells ${theirs === 'You' ? 'you' : theirs}`, detail: o.told ? 'On their next call, and in their app' : 'Not asked to', done: o.told },
            { title: 'Out for delivery', detail: o.out_at ? ago(o.out_at) : 'Tap below when the shop says so', done: !!o.out_at },
            { title: 'It arrived', detail: 'Anyone in the family can say so', done: false },
          ]} />
          {(o.address || !!o.slot_day) && <Card><Item left={<Badge name="house" size={48} fill="#C6E0FA" />} title={slotWords(o.slot_day, o.slot_time) || `To ${o.address?.label}`} detail={[o.address && o.slot_day ? `To ${o.address.label}` : o.address?.text, o.door_note].filter(Boolean).join('. ')} /></Card>}
          <Card label={billLine ?? ''} onPress={() => setBill(String(o.bill ?? ''))}><Item left={<Badge name="wallet" size={48} fill="#CFE8D0" />} title={billLine ?? ''} detail="Tap to add or change the total" /></Card>
          <Problem text={problem} />
          <Button title="It arrived" busy={busy === 'arrived'} onPress={() => step('arrived', { status: 'arrived' })} />
          <Pair>
            {!o.out_at ? <Button look="line" title="It’s on the way" busy={busy === 'out'} onPress={() => step('out', { status: 'out' })} /> : <Button look="line" title="Some is missing" onPress={() => setMissing([])} />}
            {mine && <Button look="line" tone={color.coralDeep} title="Take it back" onPress={cancel} />}
          </Pair>
          <Pair><Button look="line" title="Change the time" onPress={() => router.push({ pathname: '/order/change/[id]', params: { id } })} /><Button look="line" title="Something’s sold out" onPress={() => router.push({ pathname: '/order/swap/[id]', params: { id } })} /></Pair>
          <T v="small" soft center>Pal can’t see the shop’s side. It shows what your family tells it.</T>
        </>
      )}
      {sheets}
    </Screen>
  );
}
