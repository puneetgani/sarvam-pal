import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { Badge, Face, pictureFor } from '@/components/Picture';
import { Button, Card, Done, Facts, Item, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import type { Split } from '@/lib/types';
import { ago } from '@/lib/when';
import { capital, rupees } from '@/lib/words';

/** Opens the person's own UPI app with the amount filled in. The PIN is typed there, never here. */
export const upiLink = (x: Split, name: string) => `upi://pay?pa=${encodeURIComponent(x.upi)}&pn=${encodeURIComponent(name)}&am=${x.amount}.00&cu=INR&tn=${encodeURIComponent(x.title.slice(0, 40))}`;

export default function SplitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const split = useData<Split>(`/splits/${id}`);
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [opened, setOpened] = useState(false);
  const x = split.data;
  const payer = find(x?.from_id);
  const other = find(x?.to_id);
  const name = payer?.name ?? 'Someone';
  const mine = x?.to_id === me?.id;
  const answer = (status: string) => api.patch<Split>(`/splits/${id}`, { status });
  const pay = (all: boolean) => run(all ? 'all' : 'half', async () => {
    const next = x!.status === 'agreed' && !all ? x! : await answer(all ? 'all' : 'agreed');
    split.replace(next);
    if (next.upi) await Linking.openURL(upiLink(next, name)).catch(() => { throw new Error('No UPI app opened on this phone. Pay another way, then tap Yes, it went through.'); });
    setOpened(true);
  });
  if (x && !mine) {
    return (
      <Screen title={x.title} detail={`You asked ${other?.name ?? 'them'}, ${ago(x.created_at).toLowerCase()}`} {...split} onRefresh={split.refresh}>
        <Facts rows={[['All of it', rupees(x.total)], ['Their share', rupees(x.amount)], ['Answer', { waiting: 'Not yet', agreed: 'Said yes', declined: 'Not now', paid: 'Says it’s sent' }[x.status]]]} />
        {x.status === 'paid' && <T v="small" soft center>Check your bank app to be sure it reached you.</T>}
      </Screen>
    );
  }
  return (
    <Screen title={`Split this with ${name}?`} detail={x ? `Asked ${ago(x.created_at).toLowerCase()}` : undefined} right={payer && <Face name={payer.name} picture={payer.picture} color={payer.color} />} {...split} onRefresh={split.refresh}>
      {x && (
        <>
          <Card tint="pink"><Item big onTint left={<Badge name={pictureFor(x.title)} size={60} />} title={capital(x.title)} detail={x.note || undefined} /></Card>
          <Facts rows={[[`${name} paid`, rupees(x.total)], [x.amount === x.total ? 'You pay' : x.amount * 2 === x.total || x.amount * 2 === x.total - 1 ? 'Your half' : 'Your share', rupees(x.amount)], ['To', x.upi || 'No UPI ID saved']]} />
          {x.status === 'paid' ? <><Done title={`${name} can see that you paid`} /><Button title="Done" onPress={() => router.back()} /></>
            : x.status === 'declined' ? <><Done title={`${name} can see it’s not now`} /><Button look="line" title="I can after all" busy={busy === 'again'} onPress={() => run('again', async () => split.replace(await answer('waiting')))} /></>
              : opened ? (
                <>
                  <Done title="Okay" detail={x.upi ? 'Finish it in your UPI app. Pal never sees your PIN, and can’t see if it went through.' : `Pay ${name} the way you usually do. Pal can’t send money.`} />
                  <Button title="Yes, it went through" busy={busy === 'paid'} onPress={() => run('paid', async () => split.replace(await answer('paid')))} />
                  <Pair><Button look="line" title="It didn’t" onPress={() => router.push({ pathname: '/split/failed/[id]', params: { id } })} /><Button look="line" title="Later" onPress={() => router.back()} /></Pair>
                </>
              ) : (
                <>
                  <T v="small" soft center>{x.upi ? 'Nothing is sent until you pay it in your UPI app.' : `${name} hasn’t added a UPI ID on Pal. You can still say yes and pay another way.`}</T>
                  <Button title={x.upi ? `Yes, send ${rupees(x.amount)}` : `Yes, I’ll pay ${rupees(x.amount)}`} busy={busy === 'half'} onPress={() => pay(false)} />
                  <Pair>{x.amount < x.total ? <Button look="line" title="I’ll pay all of it" busy={busy === 'all'} onPress={() => pay(true)} /> : null}<Button look="line" title="Not now" busy={busy === 'no'} onPress={() => run('no', async () => { await answer('declined'); router.back(); })} /></Pair>
                </>
              )}
          <Problem text={problem} />
        </>
      )}
    </Screen>
  );
}
