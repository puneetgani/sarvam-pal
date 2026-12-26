import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, pictureFor } from '@/components/Picture';
import { Button, Card, Choices, Done, Empty, Field, Holder, Item, Note, Pair, Problem, s, Screen, T, Tick } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint, type Tint } from '@/lib/theme';
import type { Repeat, UsualBuy } from '@/lib/types';
import { capital, rupees } from '@/lib/words';

type Line = { item: string; quantity: string; price: number | null; off?: boolean };
const tints: Tint[] = ['yellow', 'green', 'pink', 'blue', 'lavender'];

/** The same list, every month. Nothing goes in Shop until someone says yes that month. */
export default function Monthly() {
  const params = useLocalSearchParams<{ person?: string }>();
  const router = useRouter();
  const repeats = useData<Repeat[]>('/repeats');
  const usuals = useData<UsualBuy[]>('/shop/usuals');
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [picked, setPicked] = useState<string | null>(params.person ?? null);
  const [edit, setEdit] = useState<Line[] | null>(null);
  const [day, setDay] = useState<Repeat['day'] | null>(null);
  const [changing, setChanging] = useState(false);
  const [extra, setExtra] = useState('');
  const [saved, setSaved] = useState(false);
  const forId = picked ?? repeats.data?.find((r) => r.due)?.for_id ?? repeats.data?.[0]?.for_id ?? usuals.data?.[0]?.for_id ?? people.find((p) => !p.me)?.id ?? people[0]?.id;
  const who = find(forId);
  const now = repeats.data?.find((r) => r.for_id === forId);
  const lines: Line[] = edit ?? now?.items ?? (usuals.data ?? []).filter((u) => u.for_id === forId).slice(0, 8).map(({ item, quantity, price }) => ({ item, quantity, price }));
  const going = lines.filter((l) => !l.off);
  const total = going.reduce((n, l) => n + (l.price ?? 0), 0);
  const unknown = going.filter((l) => !l.price).length;
  const when = day ?? now?.day ?? '1';
  const next = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toLocaleDateString('en-IN', { month: 'long' });
  const start = () => run('start', async () => { repeats.replace(await api.post('/repeats', { for_id: forId, day: when, items: going.map(({ item, quantity, price }) => ({ item, quantity, price })) })); setEdit(null); setDay(null); setChanging(false); setSaved(true); });
  const answer = (yes: boolean) => run('answer', async () => { repeats.replace(await api.post(`/repeats/${now!.id}/answer`, { yes })); if (yes) router.dismissTo('/needs'); });
  const put = (i: number, change: Partial<Line>) => setEdit(lines.map((l, k) => (k === i ? { ...l, ...change } : l)));
  const changed = !now || edit !== null || (day !== null && day !== now.day);
  return (
    <Screen title="Every month" detail={who ? `For ${who.me ? 'you' : who.name}` : undefined} right={<Holder art="calendar" fill={tint.blue} size={52} />} {...repeats} loading={repeats.loading || usuals.loading} onRefresh={repeats.refresh}>
      {people.length > 1 && <Choices options={people.map((p) => [p.id, p.me ? 'You' : p.name] as const)} value={forId ?? ''} onChange={(v) => { setPicked(v); setEdit(null); setDay(null); setSaved(false); }} />}
      {now?.due && !changing && (
        <Card tint="yellow">
          <Item onTint left={<Holder art="groceries" />} title="It’s time for this month’s list" detail="Shall Pal put it all in Shop? Nothing is ordered." />
          <Pair><Button small title="Yes, add it" busy={busy === 'answer'} onPress={() => answer(true)} /><Button small look="white" title="Not this month" onPress={() => answer(false)} /></Pair>
        </Card>
      )}
      {!lines.length && <Empty title="Nothing on this list yet" detail="Add what they need every month. Pal can fill it in by itself once things have been bought from Shop." />}
      {lines.length > 0 && (
        <Card style={{ paddingVertical: 4, gap: 0 }}>
          {lines.map((l, i) => (
            <View key={l.item} style={[s.listRow, s.ruled, { paddingVertical: 8, gap: 10 }]}>
              <Pressable disabled={!changing} accessibilityRole={changing ? 'checkbox' : undefined} accessibilityState={changing ? { checked: !l.off } : undefined} accessibilityLabel={[l.item, l.quantity, l.price ? rupees(l.price) : ''].filter(Boolean).join(', ')} onPress={() => put(i, { off: !l.off })}>
                <Item left={<Badge name={pictureFor(l.item)} size={44} fill={tint[tints[i % tints.length]]} />} title={[capital(l.item), changing ? '' : l.quantity].filter(Boolean).join(', ')} right={changing ? <Tick on={!l.off} /> : l.price ? <T v="strong">{rupees(l.price)}</T> : <T v="small" soft>No price yet</T>} />
              </Pressable>
              {changing && !l.off && <Pair><Field label="How much?" value={l.quantity} onChangeText={(quantity) => put(i, { quantity })} /><Field label="About how many rupees?" keyboardType="number-pad" value={l.price ? String(l.price) : ''} onChangeText={(t) => put(i, { price: Number(t.replace(/\D/g, '').slice(0, 6)) || null })} /></Pair>}
            </View>
          ))}
          <View accessible style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}><T soft style={{ flex: 1 }}>About, each month</T><T v="big">{total ? rupees(total) : '–'}</T></View>
          {unknown > 0 && total > 0 && <T v="small" soft style={{ paddingBottom: 10 }}>{unknown === 1 ? '1 price is' : `${unknown} prices are`} missing, so it will be more.</T>}
        </Card>
      )}
      {(changing || !lines.length) && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="Add something" value={extra} onChangeText={setExtra} placeholder="Cooking oil" /></View>
          <Button look="line" title="Add" disabled={!extra.trim() || lines.some((l) => l.item.toLowerCase() === extra.trim().toLowerCase())} onPress={() => { setEdit([...lines, { item: extra.trim(), quantity: '', price: null }]); setExtra(''); setChanging(true); }} />
        </View>
      )}
      <Choices label="When?" options={[['1', '1st'], ['2', '2nd'], ['low', 'When it runs low']]} value={when} onChange={(v) => { setDay(v); setSaved(false); }} />
      <Note icon="check" title="Pal still asks every time" detail={`${who && !who.me ? `It checks with ${who.name} first, then waits` : 'It waits'} for your yes.`} />
      <Problem text={problem} />
      {saved && !changed && <Done title="Pal will bring it up" detail={when === 'low' ? 'When one of these should be running out.' : `On the ${when === '1' ? '1st' : '2nd'}, starting with ${next}.`} />}
      {changed && <Button title={now ? 'Save' : when === 'low' ? 'Start this list' : `Start with ${next}`} busy={busy === 'start'} disabled={!going.length} onPress={start} />}
      {lines.length > 0 && <Button look="line" title={changing ? 'Done changing' : 'Change what’s in it'} onPress={() => setChanging(!changing)} />}
      {now && <Button look="white" style={{ backgroundColor: 'transparent' }} tone={color.coralDeep} title="Stop this list" busy={busy === 'stop'} onPress={() => run('stop', async () => { repeats.replace(await api.delete(`/repeats/${now.id}`)); setSaved(false); setEdit(null); })} />}
    </Screen>
  );
}
