import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Share } from 'react-native';

import { Button, Card, Choices, Done, Holder, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { Order, ShopProblem } from '@/lib/types';
import { shortDay } from '@/lib/when';
import { both, capital } from '@/lib/words';

export default function WentWrong() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const order = useData<Order>(`/orders/${id}`);
  const problems = useData<ShopProblem[]>(`/orders/${id}/problems`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [ids, setIds] = useState<string[]>([]);
  const [what, setWhat] = useState<ShopProblem['what']>('missing');
  const [want, setWant] = useState<ShopProblem['want']>('again');
  const [sent, setSent] = useState(false);
  const o = order.data;
  const who = find(o?.for_id);
  const them = who && !who.me ? who.name : null;
  const chosen = ids.length ? ids : o?.items.length === 1 ? [o.items[0].need_id] : [];
  const names = both((o?.items ?? []).filter((i) => chosen.includes(i.need_id)).map((i) => i.item.toLowerCase()));
  const one = chosen.length < 2;
  const line = `Hello, in the order from ${o ? shortDay(o.created_at) : ''}, the ${names || '…'} ${what === 'missing' ? 'didn’t come' : what === 'damaged' ? `${one ? 'was' : 'were'} damaged` : `${one ? 'was' : 'were'} the wrong one`}. ${want === 'again' ? `Please send ${one ? 'it' : 'them'} again.` : 'Please give the money back.'}`;
  const waiting = problems.data?.find((p) => p.status === 'told');
  const tell = () => run('tell', async () => {
    const r = await Share.share({ message: line });
    if (r.action === Share.dismissedAction) return;
    problems.replace(await api.post(`/orders/${id}/problems`, { need_ids: chosen, what, want }));
    setSent(true);
  });
  const settle = (yes: boolean) => run('settle', async () => { problems.replace(await api.patch(`/problems/${waiting!.id}`, { yes })); if (yes) router.dismissTo('/needs'); });
  return (
    <Screen title="What went wrong?" detail={o ? `${them ? `${them}’s` : 'Your'} basket` : undefined} right={<Holder art="groceries" fill={tint.green} size={52} />} {...order} loading={order.loading || problems.loading} onRefresh={order.refresh}>
      {o && (sent ? (
        <>
          <Done title="You’ve told the shop" detail="Their reply comes to you. Pal asks you tomorrow if it was put right." />
          <Button title="Back to Shop" onPress={() => router.dismissTo('/needs')} />
        </>
      ) : waiting ? (
        <>
          <Card tint="yellow"><T v="label" soft>You told the shop on {shortDay(waiting.created_at)}</T><T v="lead">Did they put it right?</T></Card>
          <Problem text={problem} />
          <Pair><Button title="Yes, sorted" busy={busy === 'settle'} onPress={() => settle(true)} /><Button look="line" title="Not yet" onPress={() => run('later', async () => { await api.patch(`/problems/${waiting.id}`, { yes: false }); router.back(); })} /></Pair>
        </>
      ) : (
        <>
          {o.items.length > 1 && <Choices label="Which one?" options={o.items.map((i) => [i.need_id, capital(i.item)] as const)} value={chosen} onChange={(v) => setIds(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v])} />}
          <Choices label="What happened?" options={[['missing', 'It didn’t come'], ['damaged', 'It’s damaged'], ['wrong', 'It’s the wrong one']]} value={what} onChange={setWhat} />
          <Choices label="What would you like?" options={[['again', 'Send it again'], ['refund', 'Money back']]} value={want} onChange={setWant} />
          <Card tint="yellow"><T v="label" soft>What you’ll send the shop</T><T v="said">{line}</T></Card>
          {them && <Button look="line" icon="phone" title={`Ask ${them} to check again`} onPress={() => router.push({ pathname: '/send', params: { to: who!.id, text: `Can you check the delivery once more? Is the ${names || 'order'} all right?` } })} />}
          <Problem text={problem} />
          <Button title="Tell the shop" busy={busy === 'tell'} disabled={!chosen.length} onPress={tell} />
          {want === 'again' && <T v="small" soft center>It also goes back on the family list.</T>}
        </>
      ))}
    </Screen>
  );
}
