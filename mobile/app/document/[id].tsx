import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';

import { Original } from '@/components/Original';
import { Badge, Picture } from '@/components/Picture';
import { Button, Card, Choices, Empty, Item, Note, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useSpeech } from '@/hooks/useSpeech';
import { api } from '@/lib/api';
import { paperName, slots } from '@/lib/health';
import { color, tint, type Tint } from '@/lib/theme';
import type { Doc, Health, Slot } from '@/lib/types';
import { dayName, paperDate, shortDay } from '@/lib/when';
import { quiet } from '@/lib/words';


export default function DocumentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const doc = useData<Doc>(`/documents/${id}`, 2500);
  const { find } = useFamily();
  const speech = useSpeech();
  const [original, setOriginal] = useState(false);
  const { busy, problem, run } = useAction();
  const [chosen, setChosen] = useState<Record<number, Slot[]>>({});
  const [added, setAdded] = useState<number[]>([]);
  const d = doc.data;
  const health = useData<Health>(d ? `/health/${d.person_id}` : null);
  const path = `/documents/${id}/speech`;

  const add = (i: number, m: { name: string; dose: string }, when: Slot[]) => run(`m${i}`, async () => {
    await api.post(`/health/${d!.person_id}/medicines`, { name: m.name, dose: m.dose, slots: when });
    setAdded((a) => [...a, i]);
  });
  const visit = health.data?.next_visit;
  const inVisit = !!visit && !!d?.result && d.result.questions.every((q) => visit.questions.includes(q));
  const addQuestions = () => run('ask', async () => { await api.patch(`/events/${visit!.id}`, { questions: [...new Set([...visit!.questions, ...d!.result!.questions])].slice(0, 20) }); await health.load(); });
  const remove = () => Alert.alert('Delete this?', 'The scan and its explanation are deleted for everyone who can see them.', [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => run('delete', async () => { await api.delete(`/documents/${id}`); router.back(); }) },
  ]);

  const who = find(d?.person_id);
  const dated = d?.result?.date ? `dated ${paperDate(d.result.date)}` : d ? `scanned ${shortDay(d.created_at)}` : '';
  const off = d?.result?.readings.filter((r) => r.side) ?? [];
  const usual = d?.result?.readings.filter((r) => !r.side) ?? [];
  const tints: Tint[] = ['pink', 'yellow', 'blue', 'lavender'];

  return (
    <Screen title={quiet(d?.title ?? '') || paperName[d?.kind ?? 'report']} detail={[who?.me ? 'You' : who?.name, dated].filter(Boolean).join(', ')} right={<Picture name={d?.kind === 'prescription' ? 'pills' : 'report'} width={50} />} {...doc} onRefresh={doc.refresh}>
      {d?.status === 'reading' && <><T v="lead">Pal is reading it. This takes about half a minute.</T><ActivityIndicator color={color.coral} style={{ marginTop: 20 }} /></>}
      {d?.status === 'failed' && <Empty title="Pal couldn’t read this" detail={d.error} />}
      {d?.result && (
        <>
          <T v="lead">{d.result.explanation}</T>
          <Note tint="lavender" icon="chat" title="Ask about this paper" detail="What needs care, and answers from the paper" onPress={() => router.push({ pathname: '/document/ask/[id]', params: { id } })} />
          {off.map((r, i) => (
            <Card key={r.name} tint={tints[i % tints.length]} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T v="strong" style={{ flex: 1, fontSize: 18 }}>{r.name}</T>
                <T v="lead" style={{ fontFamily: 'Urbanist-ExtraBold' }}>{r.value}</T>
              </View>
              <T>{r.about}</T>
              <T v="small" tone={color.softOnTint}>{r.side === 'low' ? 'Below' : 'Above'} the usual on this report: {r.usual}</T>
            </Card>
          ))}
          {usual.length > 0 && (
            <Card style={{ gap: 8 }}>
              <T v="label" soft>In the usual range on this report</T>
              {usual.map((r) => <View key={r.name} style={{ flexDirection: 'row', gap: 8 }}><T v="said" style={{ flex: 1 }}>{r.name}</T><T v="strong">{r.value}</T></View>)}
            </Card>
          )}
          {d.result.questions.length > 0 && (
            <Card style={{ gap: 10 }}>
              <T v="strong" style={{ fontSize: 18 }}>Ask the doctor</T>
              {d.result.questions.map((q, i) => (
                <View key={q} style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: tint.lavender, alignItems: 'center', justifyContent: 'center' }}><T v="label" maxFontSizeMultiplier={1.2}>{i + 1}</T></View>
                  <T v="said" style={{ flex: 1, paddingTop: 3 }}>{q}</T>
                </View>
              ))}
              {visit && visit.health_shared && (inVisit ? <T v="label" tone={color.teal}>On the list for {dayName(visit.starts_at, true)}’s visit</T> : <Button small look="line" title="Add these to the next visit" busy={busy === 'ask'} onPress={addQuestions} />)}
            </Card>
          )}
          {d.result.medicines.map((m, i) => {
            const when = chosen[i] ?? m.slots;
            const on = added.includes(i);
            return (
              <Card key={i} tint={on ? 'green' : 'blue'}>
                <Item onTint left={<Badge name="pills" />} title={[m.name, m.dose].filter(Boolean).join(', ')} detail={on ? 'On the medicine list' : `${m.printed ? `The paper says: ${m.printed}. ` : ''}${m.slots.length ? 'Check this against the paper.' : 'Choose the times written on the paper.'}`} />
                {!on && (
                  <>
                    <Choices options={slots} value={when} onChange={(v) => setChosen({ ...chosen, [i]: when.includes(v) ? when.filter((x) => x !== v) : [...when, v] })} />
                    <Button small title="Add to medicines" label={`Add ${m.name} to medicines`} busy={busy === `m${i}`} disabled={!when.length} onPress={() => add(i, m, when)} />
                  </>
                )}
              </Card>
            );
          })}
          <Button icon={speech.playing === path ? 'stop' : 'hear'} title={speech.playing === path ? 'Stop' : 'Hear it read out'} onPress={() => speech.toggle(path)} />
        </>
      )}
      {d?.status === 'ready' && !d.checked && <Note tint="yellow" icon="scan" title="Nobody has checked this yet" detail="Compare it with the paper" onPress={() => router.push({ pathname: '/document/check/[id]', params: { id } })} />}
      {d && d.status !== 'reading' && (
        <Pair>
          {d.result && who && !who.me ? <Button look="line" title={`Tell ${who.name}`} onPress={() => router.push({ pathname: '/send', params: { to: who.id, text: `About your ${paperName[d.kind].toLowerCase()}: ${d.result!.explanation}`.slice(0, 480) } })} /> : null}
          {d.pages > 0 ? <Button look="line" title="See the original" onPress={() => setOriginal(true)} /> : null}
        </Pair>
      )}
      <Problem text={problem} />
      {d?.result && <T v="small" soft center>Pal explains, and can misread a scan. Only the doctor diagnoses.</T>}
      {d && d.status !== 'reading' && <Button look="line" tone={color.coralDeep} title="Delete this" busy={busy === 'delete'} onPress={remove} />}
      {d && <Original doc={d} open={original} onClose={() => setOriginal(false)} />}
    </Screen>
  );
}
