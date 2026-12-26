import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { drawnFaces, Face } from '@/components/Picture';
import { Button, Choices, Field, Problem, Screen, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction } from '@/hooks/useData';
import { api } from '@/lib/api';
import { languages } from '@/lib/languages';
import { phoneNumber } from '@/lib/words';

export default function EditMe() {
  const router = useRouter();
  const { me, refresh } = useAuth();
  const { busy, problem, run } = useAction();
  const [change, setChange] = useState<Record<string, string>>({});
  if (!me) return <Screen title="Your details" loading />;
  const f = { name: me.name, place: me.place, phone: me.phone, upi: me.upi, language: me.language, role: me.role, picture: me.picture, ...change };
  const put = (c: Record<string, string>) => setChange({ ...change, ...c });
  const next = () => { const at = drawnFaces.indexOf(f.picture as (typeof drawnFaces)[number]); put({ picture: at + 1 < drawnFaces.length ? drawnFaces[at + 1] : '' }); };
  const save = () => run('save', async () => { await api.patch('/me', { ...f, name: f.name.trim(), place: f.place.trim(), phone: phoneNumber(f.phone) }); await refresh(); router.back(); });
  return (
    <Screen bar={false} title="Your details" detail="Your family sees your name, picture and city" footer={<View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}><Problem text={problem} /><Button title="Save" busy={busy === 'save'} disabled={!f.name.trim()} onPress={save} /></View>}>
      <View style={{ alignItems: 'center', gap: 10 }}><Face name={f.name || 'P'} picture={f.picture} color={me.color} size={112} ring={5} /><Button small look="line" icon="camera" title="Change picture" onPress={next} /></View>
      <Field label="Your name" value={f.name} onChangeText={(name) => put({ name })} />
      <Field label="Where you live" value={f.place} onChangeText={(place) => put({ place })} />
      <Field label="Mobile number" value={f.phone} onChangeText={(phone) => put({ phone })} keyboardType="phone-pad" />
      <T v="small" soft>You sign in with this on a new phone. Your family can’t see it unless you share it.</T>
      <Field label="UPI ID, for sharing bills" value={f.upi} onChangeText={(upi) => put({ upi: upi.trim() })} autoCapitalize="none" autoCorrect={false} placeholder="name@bank" />
      <T v="small" soft>Only someone you ask to share a bill sees it. Never a PIN.</T>
      <Choices label="Your language" options={languages.map(([l, own]) => [l, own] as const)} value={f.language} onChange={(language) => put({ language })} />
      <Choices label="In this family you are the" options={[['son', 'Son'], ['daughter', 'Daughter'], ['parent', 'Parent'], ['other', 'Someone else']]} value={f.role} onChange={(role) => put({ role })} />
    </Screen>
  );
}
