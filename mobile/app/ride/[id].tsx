import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Done, Heading, Holder, Note, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { CalendarEvent, Need } from '@/lib/types';
import { clock, dayName, shortDay } from '@/lib/when';

/** Sorting out a ride. Pal can't book or price one, so a person takes it on. */
export default function Ride() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const event = useData<CalendarEvent>(`/events/${id}`);
  const needs = useData<Need[]>('/needs');
  const { find, me } = useFamily();
  const { busy, problem, run } = useAction();
  const [told, setTold] = useState(false);
  const e = event.data;
  const who = find(e?.person_id);
  const theirs = who && !who.me ? who.name : 'you';
  const item = e ? `Ride to ${e.title.toLowerCase()}, ${shortDay(e.starts_at)}` : '';
  const listed = needs.data?.find((n) => n.item === item && n.status !== 'done');
  const take = (ride_by: string) => run('take', async () => { event.replace(await api.patch(`/events/${id}`, { ride_by })); });
  const list = () => run('list', async () => needs.replace(await api.post('/needs', { item, quantity: clock(e!.starts_at), for_id: e!.person_id ?? me!.id })));
  // Opens the app or its site and nothing more: no names, places or times go with it.
  const open = (url: string) => run('open', async () => { await Linking.openURL(url).catch(() => { throw new Error('That didn’t open on this phone.'); }); });
  const tell = () => run('tell', async () => { await api.post('/messages', { to: [who!.id], text: `Your ride for ${e!.title} on ${shortDay(e!.starts_at)} is arranged.` }); setTold(true); });
  return (
    <Screen title={`A ride for ${theirs}`} detail={e ? `${e.title}, ${dayName(e.starts_at, true)}, ${clock(e.starts_at)}` : undefined} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...event} onRefresh={event.refresh}>
      {e && (
        <>
          {e.ride_by ? (
            <>
              <Done title={e.ride_by === me?.id ? 'You’re arranging it' : `${find(e.ride_by)?.name} is arranging it`} detail="Everyone can see this on the calendar." />
              {e.ride_by === me?.id && theirs !== 'you' && (told ? <Done title={`Pal will tell ${theirs}`} detail="The next time they talk." /> : <Button title={`It’s booked, tell ${theirs}`} busy={busy === 'tell'} onPress={tell} />)}
            </>
          ) : (
            <>
              <Button title="I’ll arrange it" busy={busy === 'take'} onPress={() => take(me!.id)} />
              {listed ? <Note tint="yellow" art="car" title="It’s in Shop" detail="Anyone in the family can take it" onPress={() => router.push({ pathname: '/need/[id]', params: { id: listed.id } })} /> : <Button look="line" title="Ask the family" busy={busy === 'list'} onPress={list} />}
            </>
          )}
          <Problem text={problem} />
          {(!e.ride_by || e.ride_by === me?.id) && (
            <>
              <Heading>Book a cab yourself</Heading>
              <Rows items={[
                { key: 'uber', title: 'Open Uber', detail: 'You type in the place and pay there', left: <Holder art="car" fill={tint.yellow} />, onPress: () => open('https://m.uber.com/') },
                { key: 'ola', title: 'Open Ola', detail: 'You type in the place and pay there', left: <Holder art="car" fill={tint.blue} />, onPress: () => open('https://book.olacabs.com/') },
              ]} />
              <T v="said" soft center>Pal can’t book a cab or see prices, and has sent them nothing.</T>
            </>
          )}
          {e.ride_by === me?.id && <Button look="line" title="I can’t after all" busy={busy === 'take'} onPress={() => take('')} />}
          <Button look="white" title="Back to calendar" onPress={() => router.dismissTo('/calendar')} />
        </>
      )}
    </Screen>
  );
}
