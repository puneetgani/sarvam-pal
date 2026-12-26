import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Card, Choices, Heading, Holder, Item, Rows, Screen } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { color, tint } from '@/lib/theme';
import type { HealthOverview } from '@/lib/types';

export default function HealthPeople() {
  const router = useRouter();
  const family = useFamily();
  const overview = useData<HealthOverview>('/health');
  const rows = family.people.map((p) => ({ p, h: overview.data?.find((x) => x.person_id === p.id) })).sort((a, b) => Number(!!b.h) - Number(!!a.h));
  const [picked, setPicked] = useState('');
  const shown = rows.filter((r) => r.h);
  const pick = shown.find((r) => r.p.id === picked) ?? shown.find((r) => !r.p.me) ?? shown[0];
  return (
    <Screen title="Whose health?" detail="You see only what they share" {...overview} onRefresh={overview.refresh}>
      {rows.map(({ p, h }) => (
        <Card key={p.id} tint={h ? p.color : undefined} label={`${p.me ? 'You' : p.name}${h ? '' : ', private'}`} onPress={() => (h && p.me ? router.push({ pathname: '/health', params: { person: p.id } }) : router.push({ pathname: '/health/shared', params: { person: p.id } }))}>
          <Item big onTint={!!h} left={<Face name={p.name} picture={p.picture} color={p.color} ring={h ? 3 : 0} />} title={p.me ? 'You' : p.name}
            detail={!h ? 'Keeps this private' : h.due ? `${h.taken} of ${h.due} medicines taken today` : 'Visits and reports'} right={<Icon name={h ? 'next' : 'lock'} size={20} />} />
        </Card>
      ))}
      {pick && (
        <>
          <Heading>{pick.p.me ? 'For you' : `For ${pick.p.name}`}</Heading>
          {shown.length > 1 && <Choices options={shown.map((r) => [r.p.id, r.p.me ? 'You' : r.p.name] as const)} value={pick.p.id} onChange={setPicked} />}
          <Rows items={[
            { key: 'card', title: 'Emergency card', detail: 'Opens without internet', left: <Holder icon="phone" fill={color.alarm} />, onPress: () => router.push({ pathname: '/health/card', params: { person: pick.p.id } }) },
            { key: 'papers', title: 'All papers', detail: 'Reports and prescriptions', left: <Holder art="report" fill={tint.yellow} />, onPress: () => router.push({ pathname: '/health/papers', params: { person: pick.p.id } }) },
            { key: 'bp', title: 'BP at home', detail: 'The readings so far', left: <Holder art="bp" fill={tint.pink} />, onPress: () => router.push({ pathname: '/health/bp', params: { person: pick.p.id } }) },
          ]} />
        </>
      )}
    </Screen>
  );
}
