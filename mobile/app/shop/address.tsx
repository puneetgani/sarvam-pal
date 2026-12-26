import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face } from '@/components/Picture';
import { Button, Choices, Empty, Field, Holder, Note, Pick, Problem, Screen, Sheet, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Address } from '@/lib/types';
import { slotWords } from '@/lib/when';

/** Where a basket goes. The shop reads this from the message you send. */
export default function ShopAddress() {
  const p = useLocalSearchParams<{ address?: string; for?: string; day?: string; time?: string; door?: string; pay?: string; split?: string }>();
  const router = useRouter();
  const places = useData<Address[]>('/addresses');
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const who = find(p.for);
  const [pick, setPick] = useState<string | null>(p.address || null);
  const [door, setDoor] = useState<string | null>(p.door || null);
  const [form, setForm] = useState<{ id?: string; label: string; text: string; person: string } | null>(null);
  const list = [...(places.data ?? [])].sort((a, b) => Number(b.person_id === p.for) - Number(a.person_id === p.for));
  const on = list.find((a) => a.id === (pick ?? list[0]?.id));
  const note = door ?? on?.note ?? '';
  const save = () => run('save', async () => {
    const body = { label: form!.label.trim(), text: form!.text.trim(), person_id: form!.person || null, note: '' };
    const next = form!.id ? await api.patch<Address[]>(`/addresses/${form!.id}`, body) : await api.post<Address[]>('/addresses', body);
    places.replace(next);
    setPick(form!.id ?? next[next.length - 1].id);
    setForm(null);
  });
  const use = () => run('use', async () => {
    if (note.trim() !== on!.note) await api.patch(`/addresses/${on!.id}`, { label: on!.label, text: on!.text, note: note.trim() });
    router.dismissTo({ pathname: '/basket', params: { person: p.for ?? '', pay: p.pay ?? 'me', split: p.split ?? '', day: p.day ?? '', time: p.time ?? '', address: on!.id, door: note.trim() } });
  });
  return (
    <Screen title="Where should it go?" detail={who ? `${who.me ? 'Your' : `${who.name}’s`} basket` : undefined} {...places} onRefresh={places.refresh}>
      {!list.length && <Empty title="No address yet" detail="Add one, and everyone in the family can use it next time." />}
      {list.map((a) => {
        const face = find(a.person_id);
        return <Pick key={a.id} on={on?.id === a.id} left={face ? <Face name={face.name} picture={face.picture} color={face.color} size={48} /> : <Holder art="house" fill={tint.blue} />} title={a.label} detail={a.text} onPress={() => { setPick(a.id); setDoor(null); }} />;
      })}
      {on && (
        <>
          <Note tint="yellow" icon="clock" title={slotWords(p.day ?? '', p.time ?? '') || 'Any time'} detail="Tap to ask the shop for a time" onPress={() => router.push({ pathname: '/order/change/[id]', params: { ...p, id: 'new', address: on.id, door: note } })} />
          <Field label="Tell the delivery person" value={note} onChangeText={setDoor} placeholder="Please ring the bell twice" maxLength={120} />
          <Button title="Deliver here" busy={busy === 'use'} onPress={use} />
        </>
      )}
      <Button look="line" icon="plus" title={list.length ? 'Add another address' : 'Add an address'} onPress={() => setForm({ label: who && !who.me ? who.name : '', text: '', person: p.for ?? '' })} />
      {on && <Button look="white" style={{ backgroundColor: 'transparent' }} title="Change this address" onPress={() => setForm({ id: on.id, label: on.label, text: on.text, person: on.person_id ?? '' })} />}
      <Problem text={form ? null : problem} />
      <T v="small" soft center>Your family sees these. They go to a shop only in the message you send.</T>
      <Sheet title={form?.id ? 'Change the address' : 'Add an address'} open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            {!form.id && <Choices label="Who lives there?" options={[...people.map((x) => [x.id, x.me ? 'Me' : x.name] as const), ['', 'Nobody in the family']]} value={form.person} onChange={(person) => setForm({ ...form, person, label: form.label || (find(person)?.name ?? '') })} />}
            <Field label="What do you call it?" value={form.label} onChangeText={(label) => setForm({ ...form, label })} placeholder="Mummie and Papa" maxLength={60} />
            <Field label="Address" value={form.text} onChangeText={(text) => setForm({ ...form, text })} multiline style={{ minHeight: 100 }} placeholder="House, street, city and PIN code" maxLength={300} />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} disabled={!form.label.trim() || form.text.trim().length < 4} onPress={save} />
            {form.id && <Button look="line" tone={color.coralDeep} title="Remove this address" busy={busy === 'remove'} onPress={() => run('remove', async () => { places.replace(await api.delete(`/addresses/${form.id}`)); setPick(null); setForm(null); })} />}
          </>
        )}
      </Sheet>
    </Screen>
  );
}
