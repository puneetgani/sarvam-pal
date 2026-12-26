import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Linking, Share } from 'react-native';

import { upiLink } from '@/app/split/[id]';
import { Badge } from '@/components/Picture';
import { Button, Card, Facts, Holder, Item, Problem, Screen } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { color, tint } from '@/lib/theme';
import type { Split } from '@/lib/types';
import { capital, rupees } from '@/lib/words';

export default function PaymentFailed() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const split = useData<Split>(`/splits/${id}`);
  const { find, people } = useFamily();
  const { busy, problem, run } = useAction();
  const x = split.data;
  const name = find(x?.from_id)?.name ?? 'them';
  const helper = people.find((p) => !p.me && p.joined && p.id !== x?.from_id);
  const again = () => run('again', async () => { await Linking.openURL(upiLink(x!, name)).catch(() => { throw new Error('No UPI app opened on this phone.'); }); router.back(); });
  return (
    <Screen title="The payment didn’t go through" {...split} onRefresh={split.refresh}>
      {x && (
        <>
          <Card style={{ backgroundColor: color.alarm }}><Item big left={<Badge name="wallet" size={60} />} title="This is still unpaid" detail={`${rupees(x.amount)} to ${name}`} /></Card>
          <Card><Item left={<Holder icon="clock" fill={tint.yellow} />} title="If money left your account" detail="Banks usually send it back by themselves. Check with yours before you pay again." /></Card>
          <Facts rows={[['For', capital(x.title)], ['To', x.upi || 'No UPI ID saved']]} />
          <Problem text={problem} />
          {!!x.upi && <Button title="Try again" busy={busy === 'again'} onPress={again} />}
          <Button look="line" title="Pay another way" onPress={() => run('other', async () => { await Share.share({ message: `${rupees(x.amount)} to ${name}${x.upi ? `, UPI ID ${x.upi}` : ''}, for ${x.title}` }); })} />
          {helper && <Button look="line" title={`Ask ${helper.name} to pay`} onPress={() => router.push({ pathname: '/send', params: { to: helper.id, text: `My payment of ${rupees(x.amount)} to ${name} for ${x.title} didn’t go through. Can you pay it, and I’ll pay you back?` } })} />}
        </>
      )}
    </Screen>
  );
}
