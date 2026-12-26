import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face, Picture } from '@/components/Picture';
import { Button, Choices, Field, Problem, Rows, Screen, Sheet, OrSay } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Known } from '@/lib/types';
import { capital } from '@/lib/words';

const common = ['Mother', 'Father', 'Sister', 'Brother', 'Wife', 'Husband', 'Daughter', 'Son', 'Uncle', 'Aunt'];

/** Who everyone is to me, so "call my sister" finds the right person. Only I see this. */
export default function WhoIsWho() {
  const router = useRouter();
  const family = useFamily();
  const known = useData<Known[]>('/who');
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<{ id: string; relation: string; nickname: string } | null>(null);
  const who = family.find(form?.id);
  return (
    <Screen title="Who’s who" detail="So “call my sister” just works" {...family} onRefresh={family.refresh}>
      <View style={{ alignItems: 'center' }}><Picture name="together" width={300} height={192} /></View>
      <Rows items={family.people.filter((p) => !p.me).map((p) => {
        const k = known.data?.find((x) => x.person_id === p.id);
        return { key: p.id, title: p.name, detail: [k?.relation && `Your ${k.relation.replace(/^your /i, '').toLowerCase()}`, k?.nickname && `You call them ${k.nickname}`].filter(Boolean).join('. ') || 'Tap to say who they are to you', left: <Face name={p.name} picture={p.picture} color={p.color} />, onPress: () => setForm({ id: p.id, relation: k?.relation ?? '', nickname: k?.nickname ?? '' }) };
      })} />
      <Button look="line" icon="plus" title="Tell Pal about someone else" onPress={() => router.push('/memory/add')} />
      <OrSay>Only you see what you write here.</OrSay>
      <Sheet title={who?.name ?? ''} open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Field label="They are your" value={form.relation} onChangeText={(relation) => setForm({ ...form, relation })} placeholder="Younger sister" maxLength={60} />
            <Choices options={common.map((r) => [r, r] as const)} value={capital(form.relation)} onChange={(relation) => setForm({ ...form, relation })} />
            <Field label="Another name you use" value={form.nickname} onChangeText={(nickname) => setForm({ ...form, nickname })} placeholder="Chinni" maxLength={60} />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} onPress={() => run('save', async () => { known.replace(await api.put(`/who/${form.id}`, { relation: form.relation, nickname: form.nickname })); setForm(null); })} />
            <Button look="line" title={`Open ${who?.name}’s page`} onPress={() => { const id = form.id; setForm(null); router.push({ pathname: '/family/[id]', params: { id } }); }} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
