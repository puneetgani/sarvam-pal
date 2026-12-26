import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Share } from 'react-native';

import { When } from '@/components/When';
import { Button, Card, Choices, Done, Empty, Facts, Holder, Item, Note, Problem, s, Screen, Sheet, T, Tick } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { Health, Refill } from '@/lib/types';
import { isoDay } from '@/lib/when';
import { count, days as daysOf, rupees } from '@/lib/words';

/** Works out what to buy, and writes it for a chemist the family knows. */
export default function OrderMedicines() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const router = useRouter();
  const [days, setDays] = useState('30');
  const refill = useData<Refill[]>(`/health/${id}/refill?days=${days}`);
  const health = useData<Health>(`/health/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [off, setOff] = useState<string[] | null>(null);
  const [sent, setSent] = useState(false);
  const [until, setUntil] = useState<{ id: string; name: string; day: Date } | null>(null);
  const who = find(id);
  const them = who && !who.me ? who.name : null;
  const all = (refill.data ?? []).filter((m) => m.tablets > 0);
  const low = all.filter((m) => m.left !== null && m.left <= 7);
  const left = off ?? (low.length ? all.filter((m) => !low.includes(m)).map((m) => m.id) : []);
  const going = all.filter((m) => !left.includes(m.id));
  const paper = health.data?.documents.find((d) => d.kind === 'prescription' && d.status === 'ready');
  const price = going.reduce((n, m) => n + (m.price ?? 0), 0);
  const send = () => run('send', async () => {
    const r = await Share.share({ message: `Hello, please keep these ready${them ? ` for ${them}` : ''}:\n${going.map((m) => `• ${m.name}, ${count(m.tablets, 'tablet')}`).join('\n')}\nPlease don’t change the brand without asking us. I can show you the prescription.` });
    if (r.action === Share.dismissedAction) return;
    for (const m of going) await api.post('/needs', { item: `${m.name} tablets`, quantity: `${m.tablets}`, for_id: id });
    setSent(true);
  });
  return (
    <Screen title={them ? `${them}’s tablets` : 'Your tablets'} detail={low.length ? (low[0].left === 0 ? 'Running out today' : `${daysOf(low[0].left!)} left`) : 'What to buy next'} right={<Holder art="pills" fill={tint.blue} size={52} />} {...refill} onRefresh={refill.refresh}>
      {!all.length ? <Empty title="No regular medicines" detail="Add them to the medicine list first. Those taken only if needed aren’t counted here." /> : sent ? (
        <>
          <Done title="You’ve asked the chemist" detail="It’s in Shop too, so nobody asks twice. Once you have them, set when they run out." />
          {going.map((m) => <Button key={m.id} look="line" title={`${m.name}: set when it runs out`} onPress={() => { const d = new Date(); d.setDate(d.getDate() + (m.left ?? 0) + Number(days)); setUntil({ id: m.id, name: m.name, day: d }); }} />)}
          <Button title="Done" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <Choices label="For how long?" options={[['15', '15 days'], ['30', '30 days'], ['60', '60 days'], ['90', '90 days']]} value={days} onChange={setDays} />
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {all.map((m, i) => {
              const on = !left.includes(m.id);
              return (
                <Pressable key={m.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${m.name}, ${m.tablets} tablets`} onPress={() => setOff(on ? [...left, m.id] : left.filter((x) => x !== m.id))} style={[s.listRow, i < all.length - 1 && s.ruled]}>
                  <Item title={m.name} detail={[count(m.tablets, 'tablet'), m.left === null ? '' : m.left === 0 ? 'runs out today' : `${daysOf(m.left)} left`].filter(Boolean).join(', ')} right={<Tick on={on} />} />
                </Pressable>
              );
            })}
          </Card>
          {price > 0 && <Facts rows={[['Paid last time', rupees(price)]]} />}
          <T v="small" soft>This counts one tablet for each time of day on the list. Check it against the paper.</T>
          {paper && <Note tint="lavender" art="report" title="The prescription" detail="The chemist will ask to see it" onPress={() => router.push({ pathname: '/document/original/[id]', params: { id: paper.id } })} />}
          <Note tint="yellow" icon="phone" title="If a brand is different" detail={`Don’t accept a swap yet. ${them ? `${them}’s` : 'Your'} doctor or pharmacist decides.`} />
          <T v="small" soft center>Pal has not ordered anything.</T>
          <Problem text={problem} />
          <Button title="Send this to a chemist" busy={busy === 'send'} disabled={!going.length} onPress={send} />
          <Button look="line" title="I’ll buy them myself" busy={busy === 'self'} disabled={!going.length} onPress={() => run('self', async () => { for (const m of going) await api.post('/needs', { item: `${m.name} tablets`, quantity: `${m.tablets}`, for_id: id }); router.dismissTo('/needs'); })} />
        </>
      )}
      <Sheet title={until?.name ?? ''} open={!!until} onClose={() => setUntil(null)}>
        {until && <><When dayOnly label="They last until" value={until.day} from={new Date()} onChange={(day) => setUntil({ ...until, day })} /><Problem text={problem} /><Button title="Save" busy={busy === 'until'} onPress={() => run('until', async () => { refill.replace(await api.patch(`/medicines/${until.id}`, { until: isoDay(until.day) })); setUntil(null); })} /></>}
      </Sheet>
    </Screen>
  );
}
