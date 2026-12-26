import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Switch, View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Field, Item, Problem, s, Screen, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languages } from '@/lib/languages';
import { color } from '@/lib/theme';
import type { About, PersonDetail } from '@/lib/types';
import { clockOf } from '@/lib/when';
import { phoneNumber } from '@/lib/words';

const about: [About, string, string][] = [['medicines', 'Medicines', 'Have they been taken?'], ['goals', 'Goals', 'The ones they said yes to'], ['needs', 'What’s needed at home', 'Adds it to Shop']];
type Form = { phone: string; call_time: string; call_days: string; language: string; ask_about: About[]; name: string; place: string };

export default function CallSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { refresh } = useAuth();
  const person = useData<PersonDetail>(`/family/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<Form | null>(null);
  const [more, setMore] = useState(false);
  const p = person.data;
  const f = form ?? (p && { phone: p.phone, call_time: p.call_time, call_days: p.call_days, language: p.language, ask_about: p.ask_about, name: p.name, place: p.place });
  const put = (change: Partial<Form>) => { if (f) setForm({ ...f, ...change }); };
  const hours = ['08:00', '12:00', '18:00', '20:00'];
  const times: [string, string][] = [...new Set([...hours, f?.call_time ?? ''])].filter(Boolean).sort().map((t) => [t, clockOf(t)]);
  const some = languages.filter(([l], i) => more || i < 3 || l === f?.language);
  const save = () => run('save', async () => {
    if (!f) return;
    await api.patch(`/family/${id}`, { ...f, phone: phoneNumber(f.phone) });
    if (p?.me) await refresh();
    router.back();
  });
  return (
    <Screen title={p?.me ? 'Pal’s calls to you' : `Pal’s calls to ${p?.name ?? ''}`} detail={p?.me ? 'By phone, if you’d like them' : 'They can change these with Pal too'} right={p && <Face name={p.name} picture={find(id)?.picture} color={p.color} />} {...person} onRefresh={person.refresh}>
      {f && p && (
        <>
          {!p.me && <Field label="What you call them" value={f.name} onChangeText={(name) => put({ name })} />}
          <Field label={p.me ? 'Your phone number' : 'Their phone number'} value={f.phone} onChangeText={(phone) => put({ phone })} keyboardType="phone-pad" placeholder="10-digit mobile number" />
          {!p.me && <Field label="Where they live" value={f.place} onChangeText={(place) => put({ place })} />}
          <Choices label="How often?" options={[['daily', 'Every day'], ['some', 'Mon, Wed, Fri'], ['sunday', 'Sundays']]} value={f.call_days} onChange={(call_days) => put({ call_days })} />
          <Choices label="What time?" options={[...times, ['', 'No regular call']]} value={f.call_time} onChange={(call_time) => put({ call_time })} />
          <Choices label="In which language?" options={more ? some : [...some, ['more', 'More']]} value={f.language} onChange={(l) => (l === 'more' ? setMore(true) : put({ language: l }))} />
          <T v="label">What should Pal ask about?</T>
          <Card style={{ paddingVertical: 4, gap: 0 }}>
            {about.map(([key, title, detail], i) => {
              const on = f.ask_about.includes(key);
              return (
                <View key={key} style={[s.listRow, i < about.length - 1 && s.ruled]}>
                  <Item title={title} detail={detail} right={<Switch accessibilityLabel={title} value={on} trackColor={{ true: color.teal, false: color.off }} ios_backgroundColor={color.off} thumbColor={color.white} onValueChange={(v) => put({ ask_about: v ? [...f.ask_about, key] : f.ask_about.filter((x) => x !== key) })} />} />
                </View>
              );
            })}
          </Card>
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} disabled={!f.name.trim()} onPress={save} />
        </>
      )}
    </Screen>
  );
}
