import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Button, Heading, Holder, Rows, Screen, T } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import type { Art } from '@/lib/art';
import { color, tint, type Tint } from '@/lib/theme';
import type { PersonDetail, Topic } from '@/lib/types';

const topics: [Topic, string, string, Art | null, Tint][] = [
  ['goals', 'Their goals', 'The days they kept them', 'goals', 'pink'], ['health', 'Their health', 'Medicines, visits and reports', 'pills', 'blue'], ['calls', 'How they’re doing', 'A short note after each call', null, 'green'],
  ['memories', 'What Pal remembers', 'Never the private ones', 'stories', 'lavender'], ['urgent', 'If they’re hurt', 'Pal tells you at once', null, 'peach'], ['number', 'Their phone number', 'So you can ring from Pal', 'keypad', 'yellow'],
];

export default function TheyShare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const person = useData<PersonDetail>(`/family/${id}`);
  const { find } = useFamily();
  const p = person.data;
  const row = ([topic, title, detail, art, fill]: (typeof topics)[number], on: boolean) => ({
    key: topic, title, detail: on ? detail : 'Pal can ask them for you', left: <Holder art={art ?? undefined} icon={art ? undefined : 'phone'} fill={tint[fill]} />, right: <Icon name={on ? 'check' : 'lock'} size={20} tone={on ? color.teal : color.ink} width={on ? 3 : 2} />,
  });
  const yes = topics.filter(([t]) => p?.shares_with_me.includes(t));
  const no = topics.filter(([t]) => !p?.shares_with_me.includes(t));
  return (
    <Screen title={p ? `What ${p.name} shares` : ''} detail="They chose this themselves" right={p && <Face name={p.name} picture={find(id)?.picture} color={p.color} />} {...person} onRefresh={person.refresh}>
      {p && (
        <>
          <Heading>You hear about</Heading>
          <Rows items={[...yes.map((t) => row(t, true)), { key: 'needs', title: 'What’s needed at home', detail: 'Goes to Shop, for everyone', left: <Holder art="rice" fill={tint.yellow} />, right: <Icon name="check" size={20} tone={color.teal} width={3} /> }]} />
          {no.length > 0 && <><Heading>They keep private</Heading><Rows items={no.map((t) => row(t, false))} /></>}
          {no.length > 0 && <Button look="line" title={`Ask ${p.name} to share more`} onPress={() => router.push({ pathname: '/send', params: { to: id, text: 'Would you like to share a little more with me through Pal? Only if you want to.' } })} />}
          <T v="small" soft center>They can change their mind any time, in the app or on a call.</T>
        </>
      )}
    </Screen>
  );
}
