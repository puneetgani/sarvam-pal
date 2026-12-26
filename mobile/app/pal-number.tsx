import React from 'react';
import { Linking, Platform, View } from 'react-native';

import { Picture } from '@/components/Picture';
import { Button, Card, Empty, Holder, Item, Numbered, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api, Refused } from '@/lib/api';
import { color } from '@/lib/theme';
import { both } from '@/lib/words';

export default function PalNumber() {
  const pal = useData<{ number: string; people: string[] }>('/pal-number');
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const x = pal.data;
  const names = x?.people.map((p) => find(p)?.name ?? '').filter(Boolean) ?? [];
  // Sent from this phone, by the person holding it.
  const text = () => run('text', async () => {
    const phones: string[] = [];
    for (const p of x!.people) { try { phones.push((await api.get<{ phone: string }>(`/family/${p}/number`)).phone); } catch (e) { if (!(e instanceof Refused)) throw e; } }
    const body = encodeURIComponent(`This is Pal's number: ${x!.number}. Save it as Pal. Pal never asks for a PIN, an OTP or money.`);
    await Linking.openURL(Platform.OS === 'ios' ? `sms:/open?addresses=${phones.join(',')}&body=${body}` : `sms:${phones.join(',')}?body=${body}`).catch(() => { throw new Error('This phone can’t send texts.'); });
  });
  return (
    <Screen title="Save Pal’s number" detail="So they know who’s ringing" {...pal} onRefresh={pal.refresh}>
      <View style={{ alignItems: 'center' }}><Picture name="keypad" width={112} /></View>
      {x && (x.number ? (
        <>
          <Card tint="yellow" style={{ alignItems: 'center', gap: 2 }}><T v="small" tone={color.softOnTint}>Pal rings from</T><T v="big" selectable>{x.number}</T></Card>
          <Numbered steps={[`Text the number to ${names.length ? both(names) : 'them'}`, 'Ask someone at home to save it as “Pal”', 'When it rings, they’ll know who it is']} />
        </>
      ) : <Empty title="Pal has no phone number yet" detail="Phone calls aren’t set up on this server." />)}
      <Card style={{ backgroundColor: color.alarm }}><Item left={<Holder icon="lock" />} title="If someone else says they’re Pal" detail="Pal never asks for a PIN, an OTP or money. Hang up." /></Card>
      <Problem text={problem} />
      {!!x?.number && names.length > 0 && <Button title="Text it to them" busy={busy === 'text'} onPress={text} />}
    </Screen>
  );
}
