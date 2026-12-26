import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Field, Heading, Holder, Item, OrSay, Problem, RoundButton, Rows, Screen, Sheet } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { BigDay } from '@/lib/types';
import { longDay } from '@/lib/when';
import { eventArt } from '@/lib/words';

export default function Days() {
  const router = useRouter();
  const days = useData<BigDay[]>('/days');
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<{ title: string; at: Date; year: string; person: string } | null>(null);
  const [open, setOpen] = useState<BigDay | null>(null);
  const soon = days.data?.find((d) => d.in_days <= 30 && !find(d.person_id)?.me);
  const helper = people.find((p) => !p.me && p.joined && p.id !== soon?.person_id);
  const words = (d: BigDay) => `${d.in_days === 0 ? 'Today' : d.in_days === 1 ? 'Tomorrow' : longDay(d.on)}${d.years ? `. ${d.years} years.` : ''}`;
  const save = () => run('save', async () => {
    days.replace(await api.post('/days', { title: form!.title.trim(), month: form!.at.getMonth() + 1, day: form!.at.getDate(), year: Number(form!.year) || null, person_id: form!.person || null }));
    setForm(null);
  });
  return (
    <Screen title="Days to remember" detail="Pal reminds you a week before" right={<RoundButton icon="plus" label="Add a day" onPress={() => setForm({ title: '', at: new Date(), year: '', person: '' })} />} {...days} onRefresh={days.refresh}>
      {!days.data?.length && <><Empty title="No days yet" detail="Add birthdays, anniversaries and festivals. They come round every year." /><Button icon="plus" title="Add a day" onPress={() => setForm({ title: '', at: new Date(), year: '', person: '' })} /></>}
      {!!days.data?.length && (
        <>
          <Heading>Coming up</Heading>
          <Rows items={days.data.map((d) => { const who = find(d.person_id); return { key: d.id, title: d.title, detail: words(d), left: who && !/birthday/i.test(d.title) ? <Face name={who.name} picture={who.picture} color={who.color} size={48} /> : <Holder art={eventArt(d.title)} fill={tint[who?.color ?? 'yellow']} />, onPress: () => setOpen(d) }; })} />
        </>
      )}
      {soon && helper && <Card tint="pink"><Item onTint left={<Holder art="laddu" />} title={`Something for ${soon.title}?`} detail={words(soon)} /><Button small look="white" title={`Plan it with ${helper.name}`} style={{ alignSelf: 'flex-start' }} onPress={() => router.push({ pathname: '/send', params: { to: helper.id, text: `${soon.title} is on ${longDay(soon.on)}. Shall we plan something?` } })} /></Card>}
      <OrSay>Or say “Pal, Chachu’s birthday is on 3 March.”</OrSay>
      <Sheet title="Add a day" open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Field label="What is it?" value={form.title} onChangeText={(title) => setForm({ ...form, title })} placeholder="Papa’s birthday" maxLength={120} />
            <When dayOnly label="Which day?" value={form.at} onChange={(at) => setForm({ ...form, at })} />
            <Choices label="Whose is it?" options={[...people.map((p) => [p.id, p.me ? 'Mine' : p.name] as const), ['', 'Everyone’s']]} value={form.person} onChange={(person) => setForm({ ...form, person })} />
            <Field label="Since which year? You can leave it out." value={form.year} onChangeText={(t) => setForm({ ...form, year: t.replace(/\D/g, '').slice(0, 4) })} keyboardType="number-pad" placeholder="1988" />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} disabled={!form.title.trim()} onPress={save} />
          </>
        )}
      </Sheet>
      <Sheet title={open?.title ?? ''} open={!!open} onClose={() => setOpen(null)}>
        {open && <><Item title={words(open)} detail="Everyone in the family sees it. It comes round every year." /><Problem text={problem} /><Button look="line" title="Remove this day" busy={busy === 'remove'} onPress={() => run('remove', async () => { days.replace(await api.delete(`/days/${open.id}`)); setOpen(null); })} /></>}
      </Sheet>
    </Screen>
  );
}
