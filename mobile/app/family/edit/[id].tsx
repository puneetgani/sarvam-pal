import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Choices, Empty, Field, Problem, Screen, T, Toggles } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { PersonDetail, Settings } from '@/lib/types';
import { phoneNumber } from '@/lib/words';

type Form = Pick<PersonDetail, 'name' | 'pal_calls' | 'phone' | 'phone2' | 'speaks' | 'med_rings'>;

/** Someone without the app: what they're called, how to reach them, and how Pal speaks to them. */
export default function EditPerson() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const person = useData<PersonDetail>(`/family/${id}`);
  const settings = useData<Settings>('/settings');
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [change, setChange] = useState<Partial<Form>>({});
  const p = person.data;
  const f = p && { name: p.name, pal_calls: p.pal_calls, phone: p.phone, phone2: p.phone2, speaks: p.speaks, med_rings: p.med_rings, ...change };
  const put = (c: Partial<Form>) => setChange({ ...change, ...c });
  const save = () => run('save', async () => { await api.patch(`/family/${id}`, { ...f, name: f!.name.trim(), phone: phoneNumber(f!.phone), phone2: phoneNumber(f!.phone2) }); router.back(); });
  const remove = () => Alert.alert(`Remove ${p?.name} from the family?`, 'Everything saved about them is deleted: calls, goals, medicines and papers.', [{ text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run('remove', async () => { await api.delete(`/family/${id}`); router.dismissTo('/family'); }) }]);
  return (
    <Screen title={p ? `${p.name}’s details` : ''} detail={p?.can_manage ? 'Anyone who looks after them can change these' : undefined} right={p && <Face name={p.name} picture={find(id)?.picture} color={p.color} />} {...person} onRefresh={person.refresh}>
      {p && !p.can_manage && <Empty title={`${p.name} looks after their own details`} detail="They use the app themselves." />}
      {f && p?.can_manage && (
        <>
          <Field label="What you call them" value={f.name} onChangeText={(name) => put({ name })} maxLength={60} />
          <Field label="What Pal calls them" value={f.pal_calls} onChangeText={(pal_calls) => put({ pal_calls })} placeholder="Amma" maxLength={60} />
          <Field label="Their phone number" value={f.phone} onChangeText={(phone) => put({ phone })} keyboardType="phone-pad" placeholder="10-digit mobile number" />
          <Field label="Pal can also try" value={f.phone2} onChangeText={(phone2) => put({ phone2 })} keyboardType="phone-pad" placeholder="A neighbour or a home phone" />
          <T v="small" soft>Pal tries the second number once if nobody picks up the first. Ask whoever answers there if that’s all right.</T>
          <Choices label="How should Pal speak?" options={[['', 'Normal'], ['slower', 'Slower']]} value={f.speaks === 'louder' ? '' : f.speaks} onChange={(speaks) => put({ speaks })} />
          <T v="small" soft>Slower means shorter sentences, one thing at a time. The loudness is set on their phone.</T>
          <Toggles items={[{ key: 'med', title: 'Ring when a medicine is due', detail: settings.data?.auto_calls ? 'Asks, and once more ten minutes later. Each is a paid call.' : 'Regular calls are switched off on this server, so this won’t ring yet.', on: f.med_rings, onChange: (med_rings) => put({ med_rings }) }]} />
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} disabled={!f.name.trim()} onPress={save} />
          <Button look="line" title="When Pal calls, and in which language" onPress={() => router.push({ pathname: '/family/calls/[id]', params: { id } })} />
          {!p.me && !p.joined && <Button look="line" tone={color.coralDeep} title="Remove from the family" busy={busy === 'remove'} onPress={remove} />}
        </>
      )}
    </Screen>
  );
}
