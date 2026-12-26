import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Card, Choices, Field, Item, Problem, Screen } from '@/components/ui';
import { useAction, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languages } from '@/lib/languages';
import { color } from '@/lib/theme';
import { phoneNumber } from '@/lib/words';

type When = 'morning' | 'evening' | 'sunday';
const times: Record<When, { call_time: string; call_days: string }> = {
  morning: { call_time: '09:00', call_days: 'daily' }, evening: { call_time: '18:00', call_days: 'daily' }, sunday: { call_time: '10:00', call_days: 'sunday' },
};

export default function Invite() {
  const router = useRouter();
  const { me } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState({ name: '', place: '', phone: '' });
  const [by, setBy] = useState<'phone' | 'app'>('phone');
  const [language, setLanguage] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [when, setWhen] = useState<When>('evening');
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const name = form.name.trim();
  const speaks = language ?? 'hi-IN';
  const first = languages.filter(([l], i) => i < 4 || l === me?.language || l === speaks);

  const invite = () => run('invite', async () => {
    const calls = by === 'phone';
    const p = await api.post<{ id: string; name: string; code: string }>('/family', { name, place: form.place, language: speaks, phone: calls ? phoneNumber(form.phone) : '' });
    // They exist from here on, so a failure below must not offer to invite them again.
    if (calls) await api.patch(`/family/${p.id}`, times[when]).catch(() => {});
    router.dismissTo('/family');
    router.push({ pathname: '/family/waiting/[id]', params: { id: p.id } });
  });

  return (
    <Screen bar={false} title="Invite someone" detail={by === 'phone' ? 'They don’t need an app' : 'They join with a code'} right={name ? <Face name={name} color="yellow" /> : undefined}>
      <Field label="What do you call them?" value={form.name} onChangeText={set('name')} />
      <Choices label="How will they use Pal?" options={[['phone', 'Phone calls'], ['app', 'The app']]} value={by} onChange={setBy} />
      {by === 'phone' && <Field label="Their phone number" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="10-digit mobile number" />}
      <Field label="Where do they live?" value={form.place} onChangeText={set('place')} />
      <Choices label="Which language?" options={more ? languages : [...first, ['more', 'More']]} value={speaks} onChange={(l) => (l === 'more' ? setMore(true) : setLanguage(l))} />
      {by === 'phone' && (
        <>
          <Choices label="Best time to call" options={[['morning', 'Morning'], ['evening', 'Evening'], ['sunday', 'Sundays']]} value={when} onChange={setWhen} />
          <Card tint="green"><Item onTint left={<Round icon="phone" />} title="Pal asks them first" detail="Nothing rings yet. On the first call Pal says who it is, and carries on only if they say yes." /></Card>
        </>
      )}
      <Problem text={problem} />
      <Button title={name ? `Add ${name}` : 'Add them'} busy={busy === 'invite'} disabled={!name || (by === 'phone' && !form.phone.trim())} onPress={invite} />
    </Screen>
  );
}

function Round({ icon }: { icon: 'phone' }) {
  return <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} /></View>;
}
