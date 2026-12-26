import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Badge, pictureFor } from '@/components/Picture';
import { Button, Choices, Field, Holder, Pair, Pick, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { Order, UsualBuy } from '@/lib/types';
import { capital, rupees } from '@/lib/words';

/** The shop has none of something. You choose what happens; Pal never swaps by itself. */
export default function OutOfStock() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const order = useData<Order>(`/orders/${id}`);
  const usuals = useData<UsualBuy[]>('/shop/usuals');
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [need, setNeed] = useState('');
  const [way, setWay] = useState<'size' | 'other' | 'wait'>('size');
  const [f, setF] = useState({ item: '', quantity: '', price: '' });
  const items = order.data?.items ?? [];
  const x = items.find((i) => i.need_id === need) ?? (items.length === 1 ? items[0] : undefined);
  const who = find(order.data?.for_id);
  const them = who && !who.me ? who.name : null;
  const last = usuals.data?.find((u) => u.item.toLowerCase() === x?.item.toLowerCase())?.price;
  const name = way === 'size' ? x?.item ?? '' : f.item.trim();
  const words = [name, f.quantity.trim()].filter(Boolean).join(', ');
  const ready = way === 'wait' || (!!name && !!f.quantity.trim());
  const go = () => run('go', async () => {
    if (way === 'wait') await api.post(`/orders/${id}/wait/${x!.need_id}`);
    else await api.post(`/orders/${id}/swap`, { need_id: x!.need_id, item: name, quantity: f.quantity.trim(), price: Number(f.price) || null });
    router.back();
  });
  const ask = () => router.push({ pathname: '/send', params: { to: who!.id, text: `The shop has no ${x!.item.toLowerCase()}. ${way !== 'wait' && words ? `Is ${words} all right, or would you rather wait?` : 'Would you like something else, or would you rather wait?'}` } });
  return (
    <Screen title={x ? `${capital(x.item)} is sold out` : 'Something is sold out'} detail={x?.quantity} right={x && <Badge name={pictureFor(x.item)} fill={tint.yellow} />} {...order} onRefresh={order.refresh}>
      {items.length > 1 && <Choices label="What don’t they have?" options={items.map((i) => [i.need_id, capital(i.item)] as const)} value={need} onChange={setNeed} />}
      {x && (
        <>
          <T v="lead">Pal hasn’t swapped it. What would you like?</T>
          <Pick on={way === 'size'} left={<Badge name={pictureFor(x.item)} size={48} fill={tint.green} />} title="The same, another size" detail="If the shop offered one" onPress={() => setWay('size')} />
          <Pick on={way === 'other'} left={<Badge name={pictureFor(x.item)} size={48} fill={tint.blue} />} title="Something else" detail={them ? `${them} may not have tried it before` : 'Another brand or kind'} onPress={() => setWay('other')} />
          <Pick on={way === 'wait'} left={<Holder icon="clock" fill={tint.lavender} />} title="Wait for the usual" detail="It goes back on the family list" right={last ? rupees(last) : undefined} onPress={() => setWay('wait')} />
          {way !== 'wait' && (
            <>
              {way === 'other' && <Field label="What did the shop offer?" value={f.item} onChangeText={(item) => setF({ ...f, item })} maxLength={120} />}
              <Pair><Field label="How much?" value={f.quantity} onChangeText={(quantity) => setF({ ...f, quantity })} placeholder="10 kg" /><Field label="Price, if you know" keyboardType="number-pad" value={f.price} onChangeText={(t) => setF({ ...f, price: t.replace(/\D/g, '').slice(0, 6) })} /></Pair>
            </>
          )}
          {them && <Button look="line" icon="phone" title={`Let Pal ask ${them}`} onPress={ask} />}
          <Problem text={problem} />
          <Button title={way === 'wait' ? 'Wait for it' : 'Go with this'} busy={busy === 'go'} disabled={!ready} onPress={go} />
          <T v="small" soft center>Tell the shop what you chose. Pal can’t reach them.</T>
        </>
      )}
    </Screen>
  );
}
