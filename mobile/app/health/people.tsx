import { useRouter } from 'expo-router';
import React from 'react';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Card, Item, OrSay, Screen } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import type { HealthOverview } from '@/lib/types';

export default function HealthPeople() {
  const router = useRouter();
  const family = useFamily();
  const overview = useData<HealthOverview>('/health');
  const rows = family.people.map((p) => ({ p, h: overview.data?.find((x) => x.person_id === p.id) })).sort((a, b) => Number(!!b.h) - Number(!!a.h));
  const hidden = rows.find((r) => !r.h);
  return (
    <Screen title="Whose health?" detail="You see only what they share" {...overview} onRefresh={overview.refresh}>
      {rows.map(({ p, h }) => (
        <Card key={p.id} tint={h ? p.color : undefined} label={`${p.me ? 'You' : p.name}${h ? '' : ', private'}`} onPress={h ? () => router.push({ pathname: '/health', params: { person: p.id } }) : undefined}>
          <Item big onTint={!!h} left={<Face name={p.name} picture={p.picture} color={p.color} ring={h ? 3 : 0} />} title={p.me ? 'You' : p.name}
            detail={!h ? 'Keeps this private' : h.due ? `${h.taken} of ${h.due} medicines taken today` : 'Visits and reports'} right={<Icon name={h ? 'next' : 'lock'} size={20} />} />
        </Card>
      ))}
      <OrSay>{hidden ? `Or say “Pal, ask ${hidden.p.name} if I can see their reports.”` : 'Each person decides who sees theirs.'}</OrSay>
    </Screen>
  );
}
