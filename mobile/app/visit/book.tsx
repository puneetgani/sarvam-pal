import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Done, Field, Holder, Pick, Problem, Screen, Sheet, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint, type Tint } from '@/lib/theme';
import type { CalendarEvent, EmergencyCard } from '@/lib/types';
import { clock, isoDay, shortDay } from '@/lib/when';
import { phoneNumber } from '@/lib/words';

const tints: Tint[] = ['green', 'blue', 'lavender'];

/** Finds times that suit the family. You ring the clinic; Pal keeps what they agree to. */
export default function BookVisit() {
  const { person: id, about: first } = useLocalSearchParams<{ person: string; about?: string }>();
  const router = useRouter();
  const { find, me } = useFamily();
  const card = useData<EmergencyCard>(`/health/${id}/card`);
  const [today] = useState(() => new Date());
  const day = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const events = useData<{ events: CalendarEvent[] }>(`/events?start=${isoDay(day(1))}&end=${isoDay(day(15))}`);
  const { busy, problem, run } = useAction();
  const [about, setAbout] = useState(first ?? '');
  const [phone, setPhone] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const [rang, setRang] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  const [saved, setSaved] = useState(false);
  const who = find(id);
  const number = phone ?? card.data?.doctor_phone ?? '';
  // Weekdays, at hours when neither they nor I have anything within two hours.
  const clear = (d: Date, person?: string) => !(events.data?.events ?? []).some((e) => (!e.person_id || e.person_id === person) && Math.abs(new Date(e.starts_at).getTime() - d.getTime()) < 7200000);
  const slots: { at: Date; both: boolean }[] = [];
  for (let n = 2; n < 15 && slots.length < 3; n++) {
    const d = day(n);
    if (d.getDay() === 0) continue;
    const hit = [[10, 30], [11, 30], [17, 0]].map(([h, m]) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m)).filter((x) => clear(x, id));
    const best = hit.find((x) => clear(x, me?.id)) ?? hit[0];
    if (best) slots.push({ at: best, both: clear(best, me?.id) });
  }
  const call = () => run('call', async () => { await Linking.openURL(`tel:${phoneNumber(number)}`).catch(() => { throw new Error('This phone can’t make calls. Ring them from another one, then come back.'); }); setRang(true); });
  const save = () => run('save', async () => { await api.post('/events', { title: about.trim() || 'Doctor’s visit', starts_at: at!.toISOString(), person_id: id, place: card.data?.doctor ?? '', kind: 'visit', remind: 'both' }); setAt(null); setSaved(true); });
  return (
    <Screen title="Book a visit" detail={[card.data?.doctor, who && `for ${who.me ? 'you' : who.name}`].filter(Boolean).join(', ').replace(/^for/, 'For')} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} loading={card.loading || events.loading} error={card.error} onRefresh={card.refresh}>
      {saved ? <><Done title="It’s on the calendar" detail={who && !who.me ? `Pal reminds ${who.name} the day before and that morning.` : 'Pal reminds you the day before and that morning.'} /><Button title="Back to calendar" onPress={() => router.dismissTo('/calendar')} /></> : (
        <>
          <Field label="What’s it about?" value={about} onChangeText={setAbout} placeholder="Blood test results" maxLength={120} />
          <T v="label">Times that suit you all</T>
          {slots.map((x, i) => <Pick key={x.at.toISOString()} on={pick === i} left={<Holder icon="clock" fill={tint[tints[i % 3]]} />} title={`${shortDay(x.at.toISOString())}, ${clock(x.at.toISOString())}`} detail={x.both ? 'You’re free too' : `You have something then${who && !who.me ? `. ${who.name} is free.` : ''}`} onPress={() => setPick(i)} />)}
          <Field label="Clinic’s number" value={number} onChangeText={setPhone} keyboardType="phone-pad" placeholder="10-digit number" />
          <T v="small" soft center>Pal can’t ring clinics or book. Ask for this time, then come back.</T>
          <Problem text={at ? null : problem} />
          <Button icon="phone" title="Call the clinic" busy={busy === 'call'} disabled={!phoneNumber(number)} onPress={call} />
          <Button look={rang ? 'main' : 'line'} title="They gave us a time" onPress={() => setAt(slots[pick]?.at ?? day(2))} />
        </>
      )}
      <Sheet title="When is it?" open={!!at} onClose={() => setAt(null)}>
        {at && <><When label="The time the clinic gave" value={at} from={new Date()} onChange={setAt} /><Problem text={problem} /><Button title="Put it on the calendar" busy={busy === 'save'} onPress={save} /></>}
      </Sheet>
    </Screen>
  );
}
