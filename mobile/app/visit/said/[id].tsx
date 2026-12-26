import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Face, pictureFor } from '@/components/Picture';
import { Button, Card, Done, Empty, Field, Holder, Item, Pair, Problem, Screen, Sheet, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { CalendarEvent } from '@/lib/types';
import { dayName, longDay } from '@/lib/when';
import { capital } from '@/lib/words';

/** What came out of a visit. Pal writes a short list from what someone says, and adds nothing without a tap. */
export default function VisitSaid() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const event = useData<CalendarEvent>(`/events/${id}`);
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const rec = useRecorder();
  const [text, setText] = useState<string | null>(null);
  const [when, setWhen] = useState<Date | null>(null);
  const e = event.data;
  const out = e?.outcome;
  const who = find(e?.person_id);
  const by = find(out?.by) ?? me;
  const writing = !!e && (!out || text !== null);
  const speak = () => run('say', async () => { if (!rec.recording) { await rec.start(); return; } setText((await wordsIn(await rec.stop())).text); });
  const note = () => run('note', async () => { event.replace(await api.post(`/events/${id}/notes`, { said: text!.trim() })); setText(null); });
  const yes = (key: string, body: object) => run(key, async () => { event.replace(await api.post(`/events/${id}/notes/yes`, body)); setWhen(null); });
  const back = () => { const d = out?.next?.date ? new Date(`${out.next.date}T10:00:00`) : new Date(new Date().setFullYear(new Date().getFullYear() + 1)); d.setHours(10, 0, 0, 0); setWhen(d); };
  return (
    <Screen title="What the doctor said" detail={e ? `${e.title}, ${dayName(e.starts_at, true)}` : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...event} onRefresh={event.refresh}>
      {e && !e.health_shared && <Empty title={`${who?.name} keeps health private`} detail="They can share it with you under What Pal may share." />}
      {e?.health_shared && writing && (
        <>
          <T v="lead">Say it the way you’d tell a friend. Pal makes a short list from it.</T>
          {rec.recording ? <Card style={{ alignItems: 'center' }}><T v="label" soft>Listening. Speak in any language.</T><VoiceLine level={rec.level} /></Card>
            : <Field label="What did the doctor say?" value={text ?? ''} onChangeText={setText} multiline style={{ minHeight: 120 }} placeholder="New glasses. The eyes are fine otherwise." maxLength={2000} />}
          <Button look="line" icon={rec.recording ? 'stop' : 'mic'} title={rec.recording ? 'Stop' : 'Say it instead'} busy={busy === 'say' && !rec.recording} onPress={speak} />
          <Problem text={problem} />
          <Button title="Write it down" busy={busy === 'note'} disabled={!text?.trim() || rec.recording} onPress={note} />
          {who && !who.me && <Button look="line" icon="phone" title={`Ask ${who.name} how it went`} onPress={() => router.push({ pathname: '/send', params: { to: who.id, text: `How did the ${e.title.toLowerCase()} go? What did the doctor say?` } })} />}
        </>
      )}
      {e?.health_shared && out && !writing && (
        <>
          <Card tint={by?.color}><Item onTint left={by && <Face name={by.name} picture={by.picture} color={by.color} size={40} ring={2.5} />} title={by?.me ? 'You' : by?.name ?? 'Someone'} /><T v="lead">“{out.said}”</T></Card>
          <Card>
            <T v="strong" style={{ fontSize: 18 }}>Pal wrote down</T>
            {out.notes.map((n) => <Item key={n.title} left={<Holder icon="check" fill={tint.green} size={42} />} title={capital(n.title)} detail={n.detail} />)}
            {out.next && <Item left={<Holder icon="clock" fill={tint.yellow} size={42} />} title={capital(out.next.title)} detail={out.next.added ? `On the calendar, ${longDay(out.next.date)}` : 'Shall Pal put it on the calendar?'} />}
          </Card>
          <Problem text={when ? null : problem} />
          <Pair>{out.next && !out.next.added ? <Button title="Yes, add it" onPress={back} /> : null}<Button look="line" title="Fix something" onPress={() => setText(out.said)} /></Pair>
          {out.buy.map((b) => (b.added ? <Done key={b.item} title={`${capital(b.item)}: in Shop`} /> : (
            <Card key={b.item} tint="yellow"><Item onTint left={<Holder art={pictureFor(b.item)} />} title={capital(b.item)} detail="Add it to Shop?" /><Button small look="white" title="Add it" busy={busy === b.item} onPress={() => yes(b.item, { buy: b.item })} style={{ alignSelf: 'flex-start' }} /></Card>
          )))}
          <T v="small" soft center>This is what was told to Pal. Follow the doctor’s own paper.</T>
        </>
      )}
      <Sheet title="Put it on the calendar" open={!!when} onClose={() => setWhen(null)}>
        {when && <><T v="lead">{capital(out?.next?.title ?? '')}</T><When label="Day and time" value={when} from={new Date()} onChange={setWhen} /><T v="small" soft>This doesn’t book it with the doctor.</T><Problem text={problem} /><Button title="Add it" busy={busy === 'next'} onPress={() => yes('next', { next_date: when.toISOString() })} /></>}
      </Sheet>
    </Screen>
  );
}
