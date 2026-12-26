import React from 'react';
import { Alert, Linking } from 'react-native';

import { Button, Card, Heading, Holder, Item, Note, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { Zepto } from '@/lib/types';
import { capital } from '@/lib/words';

/** Signing in to my own Zepto, and what Pal may do there. */
export default function ZeptoScreen() {
  const zepto = useData<Zepto>('/zepto', 4000);
  const { busy, problem, run } = useAction();
  const z = zepto.data;
  const signIn = () => run('in', async () => Linking.openURL((await api.post<{ url: string }>('/zepto', {})).url));
  const signOut = () => Alert.alert('Sign out of Zepto?', 'Pal can’t look or order there until you sign in again. Orders already placed carry on.', [
    { text: 'Stay signed in', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => run('out', async () => zepto.replace(await api.delete('/zepto'))) },
  ]);
  return (
    <Screen title="Zepto" detail={z ? (z.linked ? 'Signed in with your account' : 'Not signed in') : undefined} {...zepto} onRefresh={zepto.refresh}>
      {z && !z.linked && (
        <>
          <T v="lead">Sign in, and Pal can look things up on Zepto, fill your basket and order when you say yes.</T>
          <Rows items={[
            { key: 'real', title: 'Orders are real', detail: 'They come to your address and cost real money', left: <Holder art="groceries" fill={tint.green} /> },
            { key: 'ask', title: 'Every order waits for your yes', detail: 'Pal says what is in the basket and the total first', left: <Holder icon="check" fill={tint.yellow} /> },
            { key: 'mine', title: 'Only you use it', detail: 'Your family can’t order from your account', left: <Holder icon="lock" fill={tint.lavender} /> },
          ]} />
          <Problem text={problem} />
          <Button title="Sign in to Zepto" busy={busy === 'in'} onPress={signIn} />
          <T v="small" soft center>Zepto’s own page opens and sends a code to your phone. Pal never sees the code. For now this works only on the computer Pal runs on.</T>
        </>
      )}
      {z?.linked && (
        <>
          {!z.working && <Note tint="yellow" icon="bell" title="Zepto isn’t answering" detail="Try again in a minute. If it goes on, sign out and in again." />}
          {z.working && <Card tint="green"><Item onTint left={<Holder icon="check" />} title="Ready" detail="Say “Pal, what does a litre of milk cost on Zepto?”" /></Card>}
          {z.tools.some((t) => !t.asks) && <><Heading>What Pal can do straight away</Heading><Rows items={z.tools.filter((t) => !t.asks).map((t) => ({ key: t.name, title: capital(t.title), left: <Holder icon="check" fill={tint.green} size={44} /> }))} /></>}
          {z.tools.some((t) => t.asks) && <><Heading>What waits for your yes</Heading><Rows items={z.tools.filter((t) => t.asks).map((t) => ({ key: t.name, title: capital(t.title), left: <Holder icon="lock" fill={tint.yellow} size={44} /> }))} /></>}
          <Problem text={problem} />
          <Button look="line" title="Sign out of Zepto" busy={busy === 'out'} onPress={signOut} />
        </>
      )}
    </Screen>
  );
}
