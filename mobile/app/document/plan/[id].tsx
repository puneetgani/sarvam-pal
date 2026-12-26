import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Choices, Done, Heading, Holder, Item, Note, Problem, s, Screen, T, Tick } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { foodWords, slots } from '@/lib/health';
import type { Doc, PaperPlan, Slot } from '@/lib/types';
import { isoDay, shortDay } from '@/lib/when';
import { both } from '@/lib/words';

const times = ['', 'once a day', 'twice a day', '3 times a day', '4 times a day'];

/** What the paper asks for, to look over before any of it is saved. */
export default function PlanFromPaper() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [start, setStart] = useState<Date | null>(null);
  const plan = useData<PaperPlan>(`/documents/${id}/plan${start ? `?start=${isoDay(start)}` : ''}`);
  const doc = useData<Doc>(`/documents/${id}`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<Record<string, Slot[]>>({});
  const [visitAt, setVisitAt] = useState<Record<string, Date>>({});
  const p = plan.data;
  const who = find(doc.data?.person_id);
  const theirs = who?.me ? 'your' : `${who?.name ?? 'their'}’s`;

  const flip = (key: string, on: boolean) => setTicked({ ...ticked, [key]: !on });
  const medicines = (p?.medicines ?? []).filter((m) => !m.over).map((m) => {
    const key = `m:${m.name}`;
    return { ...m, key, on: ticked[key] ?? !m.on_list, courses: m.courses.map((c) => ({ ...c, key: `${key}:${c.starts}:${c.times}`, slots: chosen[`${m.name}:${c.times}:${m.courses.indexOf(c)}`] ?? c.slots, id: `${m.name}:${c.times}:${m.courses.indexOf(c)}` })) };
  });
  const visits = (p?.visits ?? []).map((v) => ({ ...v, key: `v:${v.date}`, on: ticked[`v:${v.date}`] ?? true, at: visitAt[v.date] ?? new Date(`${v.date}T10:00:00`) }));
  const care = (p?.care ?? []).map((c) => ({ ...c, key: `c:${c.text}`, on: ticked[`c:${c.text}`] ?? true }));
  const untimed = [...new Set(medicines.filter((m) => m.on && !m.if_needed && m.courses.some((c) => !c.slots.length)).map((m) => m.name))];
  const nothing = ![...medicines, ...visits, ...care].some((x) => x.on);

  const save = () => run('save', async () => {
    await api.post(`/documents/${id}/plan`, {
      medicines: medicines.filter((m) => m.on).map((m) => ({ name: m.name, dose: m.dose, food: m.food, note: m.printed, if_needed: m.if_needed, courses: m.courses.map((c) => ({ slots: c.slots, starts: c.starts, ends: c.ends })) })),
      visits: visits.filter((v) => v.on).map((v) => ({ title: v.title, starts_at: v.at.toISOString() })),
      care: care.filter((c) => c.on).map((c) => ({ text: c.text, ends: c.ends })),
    });
    await plan.load();
  });

  return (
    <Screen bar={false} title={who ? `${who.me ? 'Your' : theirs} plan` : 'The plan'} detail={p?.done ? undefined : 'Nothing is saved until you say so'} {...plan} onRefresh={plan.refresh}
      footer={p && (
        <View style={{ paddingHorizontal: 18, paddingBottom: 34, paddingTop: 8, gap: 8 }}>
          <Problem text={problem ?? (!p.done && untimed.length ? `Choose a time for ${both(untimed)}.` : null)} />
          {p.done ? <Button title={`See ${theirs} health`} onPress={() => router.dismissTo({ pathname: '/health', params: { person: doc.data?.person_id ?? '' } })} />
            : <Button title="Put it in place" busy={busy === 'save'} disabled={untimed.length > 0 || nothing} onPress={save} />}
        </View>
      )}>
      {p?.done && <><Done title="It’s all in place" detail={`Pal brings it up when ${who?.me ? 'you talk' : `${who?.name ?? 'they'} talks to it`}.`} /><T soft>The medicines are on the list with their last days, the visits are in the family calendar, and the care at home is on the health page. You can change any of it there.</T></>}
      {p && !p.done && (
        <>
          {medicines.length > 0 && <Heading>Medicines</Heading>}
          {medicines.length > 0 && <When dayOnly label="Started on" value={start ?? new Date(`${p.start}T12:00:00`)} onChange={setStart} />}
          {medicines.map((m) => (
            <Card key={m.key} tint={m.on ? 'blue' : undefined}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: m.on }} accessibilityLabel={`Add ${m.name}`} onPress={() => flip(m.key, m.on)}>
                <Item onTint={m.on} big left={<Tick on={m.on} size={32} />} title={m.name} detail={[m.dose, foodWords[m.food]].filter(Boolean).join(', ')} />
              </Pressable>
              {m.on_list && <T v="small" soft={!m.on}>Already on Pal’s list. Tick it only if this one should be added too.</T>}
              {m.on && <T v="small">{m.corrected ? 'As corrected' : 'The paper says'}: {m.printed || 'nothing more'}.</T>}
              {m.on && m.if_needed && <T v="strong">Only if needed{m.courses[0].ends ? `, until ${shortDay(m.courses[0].ends)}` : ''}</T>}
              {m.on && !m.if_needed && m.courses.map((c) => (
                <Choices key={c.id} options={slots} value={c.slots} onChange={(v) => setChosen({ ...chosen, [c.id]: c.slots.includes(v) ? c.slots.filter((x) => x !== v) : [...c.slots, v] })}
                  label={[c.times ? times[c.times] : 'When?', m.courses.length > 1 ? `${shortDay(c.starts)} to ${shortDay(c.ends)}` : c.ends ? `until ${shortDay(c.ends)}` : m.goes_on ? 'carries on' : 'no last day printed'].join(', ')} />
              ))}
            </Card>
          ))}
          {medicines.length > 0 && <T v="small" soft>The paper says how often, not the exact times, so check that these suit {who?.me ? 'you' : who?.name ?? 'them'}.</T>}
          {p.not_on_paper.length > 0 && <Note tint="yellow" art="pills" title={`${both(p.not_on_paper)} ${p.not_on_paper.length > 1 ? 'aren’t' : 'isn’t'} on this paper`} detail="Pal leaves it on the list. Ask the doctor if it carries on." />}

          {visits.length > 0 && <Heading>Visits</Heading>}
          {visits.map((v) => (
            <Card key={v.key}>
              <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: v.on }} accessibilityLabel={`Add ${v.title}`} onPress={() => flip(v.key, v.on)}><Item big left={<Tick on={v.on} size={32} />} title={v.title} detail={v.about} /></Pressable>
              {v.on && <When label="No time is printed. Ring the hospital to check." value={v.at} onChange={(at) => setVisitAt({ ...visitAt, [v.date]: at })} />}
            </Card>
          ))}
          {visits.length > 0 && <T v="small" soft>The whole family sees the calendar. What each visit is for stays on this paper.</T>}

          {care.length > 0 && <Heading>Care at home</Heading>}
          {care.length > 0 && (
            <Card style={{ paddingVertical: 4, gap: 0 }}>
              {care.map((c, i) => (
                <Pressable key={c.key} accessibilityRole="checkbox" accessibilityState={{ checked: c.on }} accessibilityLabel={c.text} onPress={() => flip(c.key, c.on)} style={({ pressed }) => [s.listRow, i < care.length - 1 && s.ruled, pressed && { opacity: 0.6 }]}>
                  <Item left={<Tick on={c.on} size={32} />} title={c.text} detail={c.ends ? `Until ${shortDay(c.ends)}` : undefined} />
                </Pressable>
              ))}
            </Card>
          )}
          {!medicines.length && !visits.length && !care.length && <Card><Item left={<Holder art="report" />} title="Pal found nothing to set up" detail="You can add medicines and visits by hand." /></Card>}
        </>
      )}
    </Screen>
  );
}
