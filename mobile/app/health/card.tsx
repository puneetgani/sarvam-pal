import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Share } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Facts, Field, Note, Pair, Problem, Screen, Sheet, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useFamily } from '@/hooks/useData';
import { api, OFFLINE, Refused } from '@/lib/api';
import { dropCard, keepCard, keptCard } from '@/lib/card';
import { color } from '@/lib/theme';
import type { EmergencyCard } from '@/lib/types';
import { isoDay, longDay } from '@/lib/when';
import { both, phoneNumber } from '@/lib/words';

const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const age = (born: string) => { const b = new Date(born); const n = new Date(); return n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0); };

export default function HealthCard() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const { people, find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [card, setCard] = useState<EmergencyCard | null>(null);
  const [state, setState] = useState<{ error: string | null; offline: boolean }>({ error: null, offline: false });
  const [form, setForm] = useState<(Omit<EmergencyCard, 'first' | 'name' | 'person_id' | 'updated_at'> & { first: string[] }) | null>(null);
  const load = useCallback(async () => {
    try {
      const c = await api.get<EmergencyCard>(`/health/${id}/card`);
      setCard(c);
      setState({ error: null, offline: false });
      if (c.updated_at) await keepCard(c);
    } catch (e) {
      if (e instanceof Refused) { // they stopped sharing: the copy on this phone goes too
        if (e.status === 403 || e.status === 404) await dropCard(id);
        setCard(null);
        setState({ error: e.message, offline: false });
        return;
      }
      const kept = await keptCard(id);
      if (kept) setCard(kept);
      setState({ error: kept ? null : (e as Error).message, offline: !!kept && (e as Error).message === OFFLINE });
    }
  }, [id]);
  // The kept copy shows at once, so nobody waits for the internet in an emergency.
  useEffect(() => { keptCard(id).then((c) => c && setCard((now) => now ?? c)); }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const who = find(id);
  const name = card?.name ?? who?.name ?? '';
  const open = () => setForm({ blood: card!.blood, born: card!.born, allergies: card!.allergies, conditions: card!.conditions, doctor: card!.doctor, doctor_phone: card!.doctor_phone, first: card!.first.map((p) => p.id) });
  const save = () => run('save', async () => { const c = await api.put<EmergencyCard>(`/health/${id}/card`, { ...form, doctor_phone: phoneNumber(form!.doctor_phone) }); setCard(c); await keepCard(c); setForm(null); });
  const dial = (n: string) => run('dial', async () => { await Linking.openURL(`tel:${n}`).catch(() => { throw new Error(`This phone can’t make calls. Ring ${n} from another one.`); }); });
  const first = card ? both(card.first.map((p) => p.name)) : '';
  const send = () => Alert.alert('Send this card?', 'It has health details on it. Send it only to someone who needs it.', [{ text: 'Not now', style: 'cancel' }, { text: 'Choose who', onPress: () => {
    const c = card!;
    Share.share({ message: [`${name}, emergency card`, c.blood && `Blood group: ${c.blood}`, c.born && `Age: ${age(c.born)}`, c.allergies && `Allergic to: ${c.allergies}`, c.conditions && `Takes tablets for: ${c.conditions}`, c.doctor && `Doctor: ${[c.doctor, c.doctor_phone].filter(Boolean).join(', ')}`, ...c.first.filter((p) => p.phone).map((p) => `Call ${p.name}: ${p.phone}`)].filter(Boolean).join('\n') });
  } }]);
  const born = form?.born ? new Date(`${form.born}T12:00:00`) : new Date(1960, 0, 1);
  return (
    <Screen title="Emergency card" detail={name ? `${name}, for any doctor to read` : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} loading={!card && !state.error} error={card ? null : state.error} onRefresh={load}>
      {card && (
        <>
          <Card style={{ backgroundColor: color.alarm, flexDirection: 'row', alignItems: 'center', minHeight: 84 }}><T v="lead" style={{ flex: 1 }}>Blood group</T><T style={{ fontSize: 42, lineHeight: 50, fontFamily: 'Urbanist-ExtraBold' }}>{card.blood || '?'}</T></Card>
          <Facts rows={[['Age', card.born ? String(age(card.born)) : 'Not added'], ['Allergic to', card.allergies || 'Not added'], ['Takes tablets for', card.conditions || 'Not added'], ['Doctor', card.doctor || 'Not added'], ['Call first', first || 'Nobody chosen']]} />
          <Button icon="phone" title="Call 112" style={{ backgroundColor: color.coralDeep }} onPress={() => dial('112')} />
          {card.first.filter((p) => p.phone && p.id !== me?.id).map((p) => <Button key={p.id} look="line" icon="phone" title={`Call ${p.name}`} onPress={() => dial(p.phone)} />)}
          {!!card.doctor_phone && <Button look="line" icon="phone" title={`Call ${card.doctor || 'the doctor'}`} onPress={() => dial(card.doctor_phone)} />}
          <Problem text={form ? null : problem} />
          <Pair><Button look="line" title="Send to someone" disabled={!card.updated_at} onPress={send} /><Button look="line" title={card.updated_at ? 'Change it' : 'Fill it in'} disabled={state.offline} onPress={open} /></Pair>
          <Note icon="check" title={state.offline ? 'You’re offline. This is the kept copy.' : 'Works without internet'} detail={card.updated_at ? `It’s kept on this phone. Last changed ${longDay(card.updated_at)}.` : 'Once it’s filled in, it’s kept on this phone.'} />
        </>
      )}
      <Sheet title="Emergency card" open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Choices label="Blood group. Leave it out if you aren’t sure." options={[...groups.map((g) => [g, g] as const), ['', 'Not sure']]} value={form.blood} onChange={(blood) => setForm({ ...form, blood })} />
            {form.born ? <When dayOnly label="Date of birth" value={born} onChange={(d) => setForm({ ...form, born: isoDay(d) })} /> : <Button look="line" title="Add the date of birth" onPress={() => setForm({ ...form, born: isoDay(born) })} />}
            <Field label="Allergic to" value={form.allergies} onChangeText={(allergies) => setForm({ ...form, allergies })} placeholder="Penicillin, or None" maxLength={200} />
            <Field label="Takes tablets for" value={form.conditions} onChangeText={(conditions) => setForm({ ...form, conditions })} placeholder="BP, cholesterol" maxLength={200} />
            <Field label="Doctor" value={form.doctor} onChangeText={(doctor) => setForm({ ...form, doctor })} maxLength={120} />
            <Field label="Doctor’s number" value={form.doctor_phone} onChangeText={(doctor_phone) => setForm({ ...form, doctor_phone })} keyboardType="phone-pad" />
            <Choices label="Who should be called first?" options={people.filter((p) => p.id !== id).map((p) => [p.id, p.me ? 'Me' : p.name] as const)} value={form.first} onChange={(v) => setForm({ ...form, first: form.first.includes(v) ? form.first.filter((x) => x !== v) : [...form.first, v] })} />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
