import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Bar, Button, Card, Choices, Done, Empty, Field, Holder, Item, Problem, RoundButton, Rows, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, deep } from '@/lib/theme';
import type { BillKind, Spending } from '@/lib/types';
import { isoDay, shortDay } from '@/lib/when';
import { capital, count, rupees } from '@/lib/words';

export const billKinds: [BillKind, string][] = [['groceries', 'Groceries'], ['medicines', 'Medicines'], ['recharge', 'Phone recharge'], ['other', 'Other']];
const fills: Record<BillKind, string> = { groceries: color.teal, medicines: color.coral, recharge: deep.lavender, other: deep.yellow };

/** Only bills someone wrote down. Pal sees no bank or card. */
export default function SpendingScreen() {
  const router = useRouter();
  const [back, setBack] = useState(0);
  const month = new Date(new Date().getFullYear(), new Date().getMonth() - back, 1);
  const { people, find, me } = useFamily();
  const [between, setBetween] = useState<string | null>(null);
  const data = useData<Spending>(`/spending?month=${isoDay(month).slice(0, 7)}&between=${[me?.id, between].filter(Boolean).join(',')}`);
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<{ title: string; amount: string; kind: BillKind; split: string } | null>(null);
  const [asked, setAsked] = useState('');
  const x = data.data;
  const name = month.toLocaleDateString('en-IN', { month: 'long' });
  const nameOf = (id: string) => (id === me?.id ? 'You' : find(id)?.name ?? 'Someone');
  const top = Math.max(1, ...Object.values(x?.kinds ?? {}));
  const others = people.filter((p) => !p.me && p.joined);
  const save = () => run('save', async () => { await api.post('/bills', { title: form!.title.trim(), amount: Number(form!.amount), kind: form!.kind, split_with: form!.split || null }); setForm(null); await data.load(); });
  const ask = (to: string, amount: number) => run('ask', async () => { await api.post('/splits', { to, title: `Sharing ${name}’s spending`, total: x!.total, amount }); setAsked(nameOf(to)); });
  return (
    <Screen title="What we spent" detail={`${name}, for home`} right={<RoundButton icon="plus" label="Add a bill" onPress={() => setForm({ title: '', amount: '', kind: 'groceries', split: '' })} />} {...data} onRefresh={data.refresh}>
      {x && (
        <>
          <Card tint="yellow" style={{ gap: 2 }}>
            <T style={{ fontSize: 44, lineHeight: 52, fontFamily: 'Urbanist-ExtraBold' }}>{rupees(x.total)}</T>
            <T v="small" tone={color.softOnTint}>{x.bills.length ? `${count(x.bills.length, 'bill')} your family wrote down` : 'No bills written down'}</T>
            {x.limit > 0 && back === 0 && <View style={{ gap: 6, paddingTop: 8 }}><Bar part={x.total / x.limit} back={color.white} fill={x.total > x.limit ? color.coralDeep : color.teal} /><T v="small" tone={color.softOnTint}>{x.total > x.limit ? `${rupees(x.total - x.limit)} over your limit of ${rupees(x.limit)}` : `${rupees(x.limit - x.total)} left of ${rupees(x.limit)}`}</T></View>}
          </Card>
          <Choices options={[0, 1, 2].map((n) => [String(n), new Date(new Date().getFullYear(), new Date().getMonth() - n, 1).toLocaleDateString('en-IN', { month: 'long' })] as const)} value={String(back)} onChange={(v) => { setBack(Number(v)); setAsked(''); }} />
          {!x.bills.length && <Empty title={`Nothing written down for ${name}`} detail="Add a bill with the plus, or put the total on a shop order once it’s here." />}
          {x.bills.length > 0 && (
            <Card>
              {billKinds.filter(([k]) => x.kinds[k]).map(([k, label]) => (
                <View key={k} accessible accessibilityLabel={`${label}, ${rupees(x.kinds[k]!)}`} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row' }}><T v="said" style={{ flex: 1 }}>{label}</T><T v="strong">{rupees(x.kinds[k]!)}</T></View>
                  <Bar part={x.kinds[k]! / top} fill={fills[k]} />
                </View>
              ))}
            </Card>
          )}
          {x.paid.length > 0 && <Rows items={x.paid.map((p) => { const who = find(p.person_id); return { key: p.person_id, title: `${nameOf(p.person_id)} paid`, left: who && <Face name={who.name} picture={who.picture} color={who.color} size={44} />, right: <T v="strong">{rupees(p.amount)}</T> }; })} />}
          {x.paid.length === 1 && others.length > 0 && <Choices label="Share it equally with" options={others.filter((p) => p.id !== x.paid[0].person_id).map((p) => [p.id, p.name] as const)} value={between ?? ''} onChange={(v) => setBetween(between === v ? null : v)} />}
          {x.even.map((e) => (
            <Card key={e.from + e.to} tint="lavender">
              <Item onTint left={<Holder icon="family" />} title="To share equally" detail={`${nameOf(e.from)} ${e.from === me?.id ? 'send' : 'sends'} ${e.to === me?.id ? 'you' : nameOf(e.to)} ${rupees(e.amount)}`} right={e.to === me?.id && find(e.from)?.joined ? <Button small look="white" title={`Ask ${nameOf(e.from)}`} busy={busy === 'ask'} disabled={asked === nameOf(e.from)} onPress={() => ask(e.from, e.amount)} /> : undefined} />
            </Card>
          ))}
          {!!asked && <Done title={`${asked} will see it in What’s new`} detail="Nothing moves until they say yes and pay it themselves." />}
          <Problem text={form ? null : problem} />
          {x.bills.length > 0 && <Rows items={x.bills.map((b) => ({ key: b.id, title: capital(b.title), detail: `${nameOf(b.paid_by)}, ${shortDay(b.day)}`, right: b.paid_by === me?.id ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T v="strong">{rupees(b.amount)}</T><RoundButton icon="close" size={34} label={`Remove ${b.title}`} busy={busy === b.id} onPress={() => run(b.id, async () => { await api.delete(`/bills/${b.id}`); await data.load(); })} /></View> : <T v="strong">{rupees(b.amount)}</T> }))} />}
          <Button look="line" title={x.limit ? 'Change the monthly limit' : 'Set a monthly limit'} onPress={() => router.push('/ask-first')} />
        </>
      )}
      <Sheet title="Add a bill" open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Field label="What was it for?" value={form.title} onChangeText={(title) => setForm({ ...form, title })} placeholder="Diyas and lights" maxLength={120} />
            <Field label="How much, in rupees?" value={form.amount} onChangeText={(t) => setForm({ ...form, amount: t.replace(/\D/g, '').slice(0, 6) })} keyboardType="number-pad" />
            <Choices label="What kind?" options={billKinds} value={form.kind} onChange={(kind) => setForm({ ...form, kind })} />
            {others.length > 0 && <Choices label="Ask someone for half?" options={[['', 'No'], ...others.map((p) => [p.id, p.name] as const)]} value={form.split} onChange={(split) => setForm({ ...form, split })} />}
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} disabled={!form.title.trim() || !Number(form.amount)} onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
