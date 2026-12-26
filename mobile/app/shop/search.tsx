import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Ask } from '@/components/Ask';
import { Badge, Face, pictureFor } from '@/components/Picture';
import { dueWords } from '@/app/shop/usuals';
import { Button, Card, Item, Pick, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint, type Tint } from '@/lib/theme';
import type { Need, UsualBuy, Zepto } from '@/lib/types';
import { capital, rupees } from '@/lib/words';

const tints: Tint[] = ['yellow', 'green', 'blue', 'lavender'];

/** Looks through what this family has bought before. Pal has no shop of its own. */
export default function ShopSearch() {
  const router = useRouter();
  const { find, me } = useFamily();
  const zepto = useData<Zepto>('/zepto');
  const { busy, problem, run } = useAction();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [found, setFound] = useState<UsualBuy[]>([]);
  const [pick, setPick] = useState('');
  const look = (q: string) => run('look', async () => { const r = await api.get<UsualBuy[]>(`/shop/search?q=${encodeURIComponent(q.slice(0, 100))}`); setFound(r); setAsked(q); setPick(r[0]?.item ?? ''); });
  const chosen = found.find((u) => u.item === pick);
  const usual = found[0];
  const who = find(usual?.for_id);
  const add = (send: boolean) => run(send ? 'send' : 'add', async () => {
    const list = await api.post<Need[]>('/needs', chosen ? { item: chosen.item, quantity: chosen.quantity, for_id: chosen.for_id } : { item: asked, quantity: '', for_id: me?.id });
    const name = (chosen?.item ?? asked).toLowerCase();
    const mine = list.find((n) => n.status === 'open' && n.item.toLowerCase() === name);
    if (send && mine) router.push({ pathname: '/basket', params: { only: mine.id } }); else router.dismissTo('/needs');
  });
  return (
    <Screen title="Find something" detail="Say it or type it">
      <Ask label="What do you need?" value={text} onChange={setText} onDone={look} placeholder="Cooking oil" />
      {usual && who && (
        <Card tint={who.color}><Item onTint left={<Face name={who.name} picture={who.picture} color={who.color} size={48} ring={2.5} />} title={`${who.me ? 'You' : who.name} usually ${who.me ? 'get' : 'gets'} ${usual.item.toLowerCase()}`} detail={[usual.quantity, usual.every_days ? (usual.every_days >= 26 && usual.every_days <= 35 ? 'about once a month' : `about every ${usual.every_days} days`) : ''].filter(Boolean).join(', ')} /></Card>
      )}
      {found.map((u, i) => <Pick key={u.item} on={pick === u.item} left={<Badge name={pictureFor(u.item)} size={48} fill={tint[tints[i % tints.length]]} />} title={[capital(u.item), u.quantity].filter(Boolean).join(', ')} detail={capital(dueWords(u.due_in)) || 'Bought before'} right={u.price ? rupees(u.price) : undefined} onPress={() => setPick(u.item)} />)}
      {!!asked && !found.length && <Card><Item left={<Badge name={pictureFor(asked)} size={48} fill={tint.yellow} />} title={capital(asked)} detail="Your family hasn’t bought this on Pal before. You can still add it." /></Card>}
      <Problem text={problem} />
      {!!asked && (
        <>
          <Button title="Send it to a shop" busy={busy === 'send'} onPress={() => add(true)} />
          <Button look="line" title="Only add it to the list" busy={busy === 'add'} onPress={() => add(false)} />
        </>
      )}
      <T v="small" soft center>Pal looks through what your family bought before, at the price you paid.{zepto.data?.linked ? ' For today’s prices on Zepto, ask Pal out loud.' : ''}</T>
    </Screen>
  );
}
