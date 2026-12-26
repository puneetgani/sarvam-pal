import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Original } from '@/components/Original';
import { Button, Card, Choices, Empty, Facts, Field, Heading, Holder, Pair, Problem, s, Screen, Sheet, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Doc, Health } from '@/lib/types';
import { isoDay, paperDate, shortDay } from '@/lib/when';
import { quiet } from '@/lib/words';

const number = /^\d{1,6}(\.\d{1,3})?$/;

type Med = { key: string; name: string; dose: string; printed: string };
type Visit = { key: string; title: string; date: string; about: string };
let made = 0;
const key = () => `k${made++}`;

/** What Pal read, next to the paper, before anyone relies on it. */
export default function CheckScan() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const doc = useData<Doc>(`/documents/${id}`, 2500);
  const d = doc.data;
  const health = useData<Health>(d ? `/health/${d.person_id}` : null);
  const { find, people, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [edit, setEdit] = useState<{ title: string; date: string; values: Record<string, string>; medicines: Med[]; visits: Visit[] } | null>(null);
  const [original, setOriginal] = useState(false);
  const who = find(d?.person_id);
  const r = d?.result;
  const save = () => run('fix', async () => {
    const readings = Object.entries(edit!.values).filter(([k, v]) => r!.readings.some((x) => x.name === k && x.value !== v)).map(([name, value]) => ({ name, value: value.trim() }));
    if (readings.some((x) => !number.test(x.value))) throw new Error('A result should be a plain number, such as 12.4.');
    doc.replace(await api.patch(`/documents/${id}`, { title: edit!.title.trim(), date: edit!.date.trim(), readings,
      ...(d!.kind !== 'report' && { medicines: edit!.medicines.map((m) => ({ name: m.name.trim(), dose: m.dose.trim(), printed: m.printed.trim() })) }),
      ...(d!.kind === 'discharge' && { visits: edit!.visits.map((v) => ({ title: v.title.trim(), date: v.date, about: v.about })) }),
    }));
    setEdit(null);
  });
  const open = () => setEdit({
    title: r!.title, date: r!.date, values: Object.fromEntries(r!.readings.filter((x) => number.test(x.value)).map((x) => [x.name, x.value])),
    medicines: r!.medicines.map((m) => ({ key: key(), name: m.name, dose: m.dose, printed: m.printed })),
    visits: r!.follow_ups.map((v) => ({ key: key(), ...v })),
  });
  const med = (k: string, change: Partial<Med>) => setEdit({ ...edit!, medicines: edit!.medicines.map((m) => (m.key === k ? { ...m, ...change } : m)) });
  const visit = (k: string, change: Partial<Visit>) => setEdit({ ...edit!, visits: edit!.visits.map((v) => (v.key === k ? { ...v, ...change } : v)) });
  const unnamed = !!edit && (!edit.title.trim() || edit.medicines.some((m) => !m.name.trim()) || edit.visits.some((v) => !v.title.trim()));
  const right = () => run('ok', async () => { await api.patch(`/documents/${id}`, { checked: true }); router.replace({ pathname: d!.kind === 'discharge' ? '/document/ask/[id]' : '/document/[id]', params: { id } }); });
  const again = () => run('again', async () => { await api.delete(`/documents/${id}`); router.replace({ pathname: '/health/scan', params: { person: d!.person_id, kind: d!.kind } }); });

  const names = health.data?.shared_with ?? [];
  const viewers = people.filter((p) => p.id !== d?.person_id && names.includes(p.name));
  const mayLimit = !!me && !!d && (me.id === d.person_id || me.id === d.uploaded_by) && viewers.some((p) => !p.me);
  const only = d?.only_for ?? [];
  const chosen = only.length ? viewers.filter((p) => only.includes(p.id)).map((p) => p.id) : ['all'];
  const limit = (v: string) => run('who', async () => {
    const fixed = [d!.person_id, me!.id];
    const now = only.filter((x) => !fixed.includes(x));
    const next = v === 'all' ? [] : v === 'us' ? fixed : [...new Set([...fixed, ...(now.includes(v) ? now.filter((x) => x !== v) : [...now, v])])];
    doc.replace(await api.patch(`/documents/${id}`, { only_for: next }));
  });
  const us = only.length > 0 && !viewers.some((p) => !p.me && only.includes(p.id));

  return (
    <Screen bar={false} title={d?.status === 'ready' ? 'Did Pal get it right?' : d?.status === 'failed' ? 'That didn’t work' : 'Pal is reading it'} detail={d?.status === 'ready' ? 'Check it against the paper' : d?.status === 'failed' ? undefined : 'This takes about half a minute'} right={<Holder art={d?.kind === 'prescription' ? 'pills' : 'report'} fill={tint.blue} />} {...doc} onRefresh={doc.refresh}
      footer={d && d.status !== 'reading' && (
        <View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 10 }}>
          <Problem text={edit ? null : problem} />
          {r && <Button title="Yes, that’s right" busy={busy === 'ok'} onPress={right} />}
          <Button look="line" title="Scan again" busy={busy === 'again'} onPress={again} />
        </View>
      )}>
      {d?.status === 'reading' && <ActivityIndicator color={color.coral} style={{ marginTop: 60 }} />}
      {d?.status === 'failed' && <Empty title="Pal couldn’t read this" detail={d.error} />}
      {r && d && (
        <>
          <Pair>
            <Button look="line" title="Edit" label="Edit what Pal read" onPress={open} />
            {d.pages > 0 && <Button look="line" title="See the original" onPress={() => setOriginal(true)} />}
          </Pair>
          <Facts rows={[
            ['Whose', who?.me ? 'Yours' : who?.name ?? ''], ['What', quiet(r.title)], ['Date', paperDate(r.date) || 'Not found'],
            ...r.readings.map((x) => [x.name, x.value] as [string, string]),
            ...r.follow_ups.map((v) => [v.title, shortDay(v.date)] as [string, string]),
          ]} />
          {r.medicines.length > 0 && (
            <Card style={{ paddingVertical: 4, gap: 0 }}>
              {r.medicines.map((m, i) => (
                <View key={m.name + i} accessible style={[{ paddingVertical: 12, gap: 2 }, i < r.medicines.length - 1 && s.ruled]}><T v="strong">{[m.name, m.dose].filter(Boolean).join(' ')}</T><T v="said">{m.printed || 'Nothing more is printed'}</T></View>
              ))}
            </Card>
          )}
          {mayLimit && <Choices label="Who may see it?" options={[['us', who?.me ? 'Only me' : `${who?.name} and you`], ...viewers.filter((p) => !p.me).map((p) => [p.id, `${p.name} too`] as const), ['all', who?.me ? 'All who see my health' : 'All who see their health']]} value={us ? 'us' : chosen} onChange={limit} />}
          <T v="small" soft center>Pal can misread a scan, so numbers and names are worth a second look.</T>
          <Original doc={d} open={original} onClose={() => setOriginal(false)} />
        </>
      )}
      <Sheet title="Edit what Pal read" open={!!edit} onClose={() => setEdit(null)}>
        {edit && (
          <>
            <Field label="What is it?" value={edit.title} onChangeText={(title) => setEdit({ ...edit, title })} />
            {/^\d{4}-\d{2}-\d{2}$/.test(edit.date) ? <When dayOnly label="Date on the paper" value={new Date(`${edit.date}T12:00:00`)} onChange={(day) => setEdit({ ...edit, date: isoDay(day) })} />
              : <Field label="Date on the paper" value={edit.date} onChangeText={(date) => setEdit({ ...edit, date })} />}
            {Object.entries(edit.values).map(([k, v]) => <Field key={k} label={k} value={v} keyboardType="decimal-pad" onChangeText={(x) => setEdit({ ...edit, values: { ...edit.values, [k]: x } })} />)}
            {d?.kind !== 'report' && (
              <>
                <Heading>Medicines</Heading>
                {edit.medicines.map((m) => (
                  <Card key={m.key}>
                    <Field label="Medicine" value={m.name} maxLength={120} onChangeText={(name) => med(m.key, { name })} />
                    <Field label="Strength" placeholder="Such as 500 mg" value={m.dose} maxLength={60} onChangeText={(dose) => med(m.key, { dose })} />
                    <Field label="How to take it, and for how long" placeholder="Such as 1 tablet twice a day, 5 days" value={m.printed} maxLength={300} multiline onChangeText={(printed) => med(m.key, { printed })} />
                    <Button small look="line" tone={color.coralDeep} title="Remove" label={`Remove ${m.name || 'this medicine'}`} onPress={() => setEdit({ ...edit, medicines: edit.medicines.filter((x) => x.key !== m.key) })} style={{ alignSelf: 'flex-start' }} />
                  </Card>
                ))}
                <Button look="line" icon="plus" title="Add a medicine" onPress={() => setEdit({ ...edit, medicines: [...edit.medicines, { key: key(), name: '', dose: '', printed: '' }] })} />
              </>
            )}
            {d?.kind === 'discharge' && (
              <>
                <Heading>Visits</Heading>
                {edit.visits.map((v) => (
                  <Card key={v.key}>
                    <Field label="Visit" value={v.title} maxLength={120} onChangeText={(title) => visit(v.key, { title })} />
                    <When dayOnly label="Day" value={new Date(`${v.date}T12:00:00`)} onChange={(day) => visit(v.key, { date: isoDay(day) })} />
                    <Button small look="line" tone={color.coralDeep} title="Remove" label={`Remove ${v.title || 'this visit'}`} onPress={() => setEdit({ ...edit, visits: edit.visits.filter((x) => x.key !== v.key) })} style={{ alignSelf: 'flex-start' }} />
                  </Card>
                ))}
                <Button look="line" icon="plus" title="Add a visit" onPress={() => setEdit({ ...edit, visits: [...edit.visits, { key: key(), title: '', date: isoDay(new Date()), about: '' }] })} />
              </>
            )}
            <Problem text={problem ?? (unnamed ? 'Give everything a name, or remove it.' : null)} />
            <Button title="Save" busy={busy === 'fix'} disabled={unnamed} onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
