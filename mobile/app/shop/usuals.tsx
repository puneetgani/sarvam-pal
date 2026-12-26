import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { Picture, pictureFor } from '@/components/Picture';
import { Button, Card, Empty, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint, type Tint } from '@/lib/theme';
import type { UsualBuy } from '@/lib/types';
import { capital, rupees } from '@/lib/words';

const tints: Tint[] = ['yellow', 'green', 'pink', 'blue', 'lavender'];
export const dueWords = (d: number | null) => (d === null ? '' : d <= 0 ? 'due now' : d <= 4 ? 'due soon' : d <= 10 ? 'next week' : `in ${d} days`);

export default function Usuals() {
  const router = useRouter();
  const usuals = useData<UsualBuy[]>('/shop/usuals');
  const { busy, problem, run } = useAction();
  const add = (u: UsualBuy) => run(u.item, async () => { await api.post('/needs', { item: u.item, quantity: u.quantity, for_id: u.for_id }); await usuals.load(); });
  const list = usuals.data ?? [];
  const rows = Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));
  return (
    <Screen title="The usuals" detail="What your family buys most" {...usuals} onRefresh={usuals.refresh}>
      {!list.length && <Empty title="Nothing here yet" detail="Things move here once someone has got them from Shop. After two times, Pal can tell when they run out." />}
      {rows.map((row, r) => (
        <View key={row[0].item} style={{ flexDirection: 'row', gap: 10 }}>
          {row.map((u, i) => (
            <Card key={u.item} style={{ flex: 1, padding: 10, gap: 8 }}>
              <View style={{ height: 104, borderRadius: 14, backgroundColor: tint[tints[(r * 2 + i) % tints.length]], alignItems: 'center', justifyContent: 'center' }}><Picture name={pictureFor(u.item)} width={78} /></View>
              <View style={{ flex: 1 }}>
                <T v="strong">{[capital(u.item), u.quantity].filter(Boolean).join(', ')}</T>
                <T v="small" soft>{capital([u.price ? rupees(u.price) : '', dueWords(u.due_in)].filter(Boolean).join(', ') || `Got ${u.times === 1 ? 'once' : `${u.times} times`}`)}</T>
              </View>
              {u.on_list ? <Button small icon="check" title="Added" label={`${u.item} is in Shop`} disabled style={{ opacity: 1 }} onPress={() => {}} /> : <Button small look="line" icon="plus" title="Add" label={`Add ${u.item} to Shop`} busy={busy === u.item} onPress={() => add(u)} />}
            </Card>
          ))}
          {row.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ))}
      <Problem text={problem} />
      <Pair><Button look="line" title="Find more" onPress={() => router.push('/shop/search')} /><Button title="See basket" onPress={() => router.push('/basket')} /></Pair>
    </Screen>
  );
}
