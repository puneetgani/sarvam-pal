import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Choices, Empty, Heading, Holder, Note, OrSay, RoundButton, Rows, Screen } from '@/components/ui';
import { useData, useFamily } from '@/hooks/useData';
import { paperName } from '@/lib/health';
import { tint } from '@/lib/theme';
import type { Health, Pressure } from '@/lib/types';
import { ago, monthName, shortDay } from '@/lib/when';
import { quiet } from '@/lib/words';

export default function Papers() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const router = useRouter();
  const health = useData<Health>(`/health/${id}`, 6000);
  const bp = useData<{ readings: Pressure[] }>(`/health/${id}/bp`);
  const { find } = useFamily();
  const [kind, setKind] = useState('');
  const who = find(id);
  const docs = (health.data?.documents ?? []).filter((d) => !kind || d.kind === kind);
  const months = new Map<string, typeof docs>();
  for (const d of docs) { const m = monthName(new Date(d.created_at)); months.set(m, [...(months.get(m) ?? []), d]); }
  const last = bp.data?.readings[0];
  return (
    <Screen title={who && !who.me ? `${who.name}’s papers` : 'Your papers'} detail="Everything in one place" right={<RoundButton icon="scan" label="Scan a paper" onPress={() => router.push({ pathname: '/health/scan', params: { person: id, kind: 'report' } })} />} {...health} onRefresh={health.refresh}>
      <Choices options={[['', 'All'], ['report', 'Reports'], ['prescription', 'Prescriptions'], ['discharge', 'Hospital']]} value={kind} onChange={setKind} />
      {!docs.length && <Empty title="No papers here yet" detail="Scan one with the button at the top. Pal explains it in plain words." />}
      {[...months].map(([month, list]) => (
        <React.Fragment key={month}>
          <Heading>{month}</Heading>
          <Rows items={list.map((d) => ({
            key: d.id, title: quiet(d.title) || paperName[d.kind], detail: d.status === 'reading' ? 'Pal is reading it' : d.status === 'failed' ? 'Pal could not read it' : `${paperName[d.kind]}, ${shortDay(d.created_at)}`,
            left: <Holder art={d.kind === 'prescription' ? 'pills' : 'report'} fill={d.kind === 'prescription' ? tint.lavender : tint.yellow} />, onPress: () => router.push({ pathname: d.kind === 'discharge' ? '/document/ask/[id]' : '/document/[id]', params: { id: d.id } }),
          }))} />
        </React.Fragment>
      ))}
      {!kind && <Rows items={[{ key: 'bp', title: 'BP readings', detail: last ? `${last.upper} / ${last.lower}, ${ago(last.at).toLowerCase()}` : 'None written down yet', left: <Holder art="bp" fill={tint.blue} />, onPress: () => router.push({ pathname: '/health/bp', params: { person: id } }) }]} />}
      <Note icon="phone" title={`${who && !who.me ? who.name : 'You'} can ask too`} detail="Just say “Pal, what did my report say?”" />
      <OrSay>Only people this health is shared with see these.</OrSay>
    </Screen>
  );
}
