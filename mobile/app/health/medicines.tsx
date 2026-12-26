import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Picture } from '@/components/Picture';
import { Button, Card, Heading, Holder, Item, Note, OrSay, Problem, RoundButton, Rows, s, Screen, T, Tick, Toggles } from '@/components/ui';
import { Week } from '@/components/Week';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { dosesOf, foodWords, isPast } from '@/lib/health';
import { color, tint } from '@/lib/theme';
import type { Health, Medicine, MedicineDay, Need, PersonDetail } from '@/lib/types';
import { daysAway, shortDay } from '@/lib/when';
import { capital, days } from '@/lib/words';

/** When to take it, and until when. */
const told = (m: Medicine) => [m.slots.length ? capital(m.slots.map((x) => x.slot).join(', ')) : 'Only if needed', m.ends && `until ${shortDay(m.ends)}`].filter(Boolean).join(', ');

export default function Medicines() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const router = useRouter();
  const health = useData<Health>(`/health/${id}`);
  const week = useData<MedicineDay[]>(`/health/${id}/week`);
  const needs = useData<Need[]>('/needs');
  const person = useData<PersonDetail>(`/family/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const who = find(id);
  const h = health.data;
  const doses = dosesOf(h?.medicines ?? []);
  const late = doses.find((d) => !d.taken && isPast(d.slot));
  const missed = (week.data ?? []).flatMap((d) => (daysAway(d.day) < 0 ? d.missed.map((m) => `${m.name}, ${new Date(d.day).toLocaleDateString('en-IN', { weekday: 'long' })} ${m.slot}`) : []));
  const mark = (m: Medicine, slot: string, taken: boolean | null) => run(m.id + slot, async () => { health.replace(await api.put(`/medicines/${m.id}/today`, { slot, taken: taken ? null : true })); week.refresh(); });
  const remove = (m: Medicine) => Alert.alert(`Remove ${m.name} from the list?`, 'This only changes the list in Pal. Ask the doctor before anyone stops a medicine.', [
    { text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(m.id, async () => health.replace(await api.delete(`/medicines/${m.id}`))) },
  ]);
  const add = () => router.push({ pathname: '/health/add', params: { person: id } });
  const low = (h?.medicines ?? []).filter((m) => m.until && daysAway(m.until) <= 7);
  const listed = (m: Medicine) => needs.data?.some((n) => n.status !== 'done' && n.item.toLowerCase().includes(m.name.toLowerCase()));
  const put = (m: Medicine) => run(`n${m.id}`, async () => needs.replace(await api.post('/needs', { item: `${m.name} tablets`, quantity: m.dose, for_id: id })));
  return (
    <Screen title={who?.me ? 'Your medicines' : `${who?.name ?? ''}’s medicines`} detail={who?.me ? "Pal asks about them when you talk" : "Pal asks about them when they talk"} right={<RoundButton icon="plus" label="Add a medicine" onPress={add} />} {...health} onRefresh={() => { health.refresh(); week.refresh(); }}>
      {h && (
        <>
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {!doses.length && <View style={s.listRow}><T soft>None on the list yet.</T></View>}
            {doses.map(({ m, slot, when, taken }, i) => (
              <Pressable key={m.id + slot} accessibilityRole="checkbox" accessibilityState={{ checked: !!taken }} accessibilityLabel={`${m.name}, ${when}`} disabled={busy === m.id + slot} onPress={() => mark(m, slot, taken)} style={({ pressed }) => [s.listRow, i < doses.length - 1 && s.ruled, pressed && { opacity: 0.6 }]}>
                <Item left={<Tick on={!!taken} size={32} />} title={[m.name, m.dose].filter(Boolean).join(', ')} detail={[when, foodWords[m.food], taken === false ? 'missed' : ''].filter(Boolean).join(', ')} />
              </Pressable>
            ))}
          </Card>
          <Problem text={problem} />
          {doses.length > 0 && week.data && (
            <Card>
              <T v="strong">Last 7 days</T>
              <View style={{ flexDirection: 'row' }}><Week days={week.data.map((d) => d.due > 0 && d.taken >= d.due)} off={color.rule} /></View>
              <T v="small" soft>{missed.length ? `Not confirmed: ${missed.slice(0, 3).join('; ')}${missed.length > 3 ? `, and ${missed.length - 3} more` : ''}.` : 'Nothing missed before today.'}</T>
            </Card>
          )}
          {low.map((m) => {
            const left = daysAway(m.until);
            return (
              <Card key={m.id} tint="yellow">
                <Item onTint left={<Holder art="pills" />} title={left < 0 ? `${m.name} should have run out` : left === 0 ? `${m.name} runs out today` : `${m.name}: ${days(left)} left`} detail={listed(m) ? 'On the Shop list' : 'Not on the family list yet'} />
                <Button small title="Order more" onPress={() => router.push({ pathname: '/health/order', params: { person: id } })} style={{ alignSelf: 'flex-start' }} />
                {!listed(m) && <Button small look="white" title="Add it to Shop" busy={busy === `n${m.id}`} onPress={() => put(m)} style={{ alignSelf: 'flex-start' }} />}
              </Card>
            );
          })}
          {late && !who?.me && <Note tint="pink" icon="bell" title={`${late.m.name} isn’t confirmed`} detail={`${late.when} dose. See what you can do.`} onPress={() => router.push({ pathname: '/health/missed', params: { person: id, medicine: late.m.id, slot: late.slot } })} />}
          {h.medicines.length > 0 && (
            <>
              <Heading>The list</Heading>
              <Rows items={h.medicines.map((m) => ({ key: m.id, title: m.name, detail: told(m), left: <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tint.blue, alignItems: 'center', justifyContent: 'center' }}><Picture name="pills" width={32} /></View>, right: <Button small look="line" tone={color.coralDeep} title="Remove" label={`Remove ${m.name}`} busy={busy === m.id} onPress={() => remove(m)} /> }))} />
            </>
          )}
          {h.later.length > 0 && (
            <>
              <Heading>Later</Heading>
              <Rows items={h.later.map((m) => ({ key: m.id, title: m.name, detail: `${told(m)}. From ${shortDay(m.starts)}`, left: <Holder art="pills" fill={tint.lavender} size={44} />, right: <Button small look="line" tone={color.coralDeep} title="Remove" label={`Remove ${m.name} from ${shortDay(m.starts)}`} busy={busy === m.id} onPress={() => remove(m)} /> }))} />
            </>
          )}
          {h.medicines.length > 0 && !low.length && <Button look="line" title="Order more" onPress={() => router.push({ pathname: '/health/order', params: { person: id } })} />}
          {!!person.data?.can_manage && !person.data.joined && person.data.has_phone && <Toggles items={[{ key: 'ring', title: 'Ring when a medicine is due', detail: 'Pal calls and asks. Each is a paid call.', on: person.data.med_rings, disabled: busy === 'ring', onChange: (med_rings) => run('ring', async () => { await api.patch(`/family/${id}`, { med_rings }); await person.load(); }) }]} />}
          {!h.medicines.length && <Button icon="plus" title="Add a medicine" onPress={add} />}
          <OrSay>{who?.me ? 'Or say “Pal, I took my medicine.”' : `Or say “Pal, has ${who?.name} had the tablet?”`}</OrSay>
        </>
      )}
    </Screen>
  );
}
