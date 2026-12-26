import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';

import { Badge, Face, pictureFor } from '@/components/Picture';
import { Button, Card, Empty, Holder, Item, Pair, Problem, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useSpeech } from '@/hooks/useSpeech';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Clip, Goal, Need, Note, Update } from '@/lib/types';
import { ago, daysAway } from '@/lib/when';
import { capital } from '@/lib/words';

/** What came out of someone's call with Pal, as far as they chose to share it. */
export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { find } = useFamily();
  const notes = useData<Note[]>('/notes');
  const needs = useData<Need[]>('/needs');
  const updates = useData<Update[]>('/updates');
  const goals = useData<Goal[]>('/goals');
  const { busy, problem, run } = useAction();
  const speech = useSpeech();
  const note = notes.data?.find((n) => n.id === id);
  const clips = useData<Clip[]>(note ? `/clips?kind=voice&person_id=${note.person_id}` : null);
  const voice = clips.data?.find((c) => daysAway(c.created_at) >= -7);
  const who = find(note?.person_id);
  const name = who?.name ?? '';
  const latest = notes.data?.find((n) => n.person_id === note?.person_id)?.id === id;
  const open = latest ? needs.data?.filter((n) => n.for_id === note?.person_id && n.status === 'open') ?? [] : [];
  const said = latest ? updates.data?.find((u) => u.from_id === note?.person_id && daysAway(u.created_at) >= -1) : undefined;
  const kept = latest ? goals.data?.filter((g) => g.person_id === note?.person_id && g.progress_shared && g.streak > 0) ?? [] : [];
  const path = `/updates/${said?.id}/speech`;
  const take = () => run('take', async () => {
    for (const n of open) needs.replace(await api.patch(`/needs/${n.id}`, { status: 'claimed' }));
  });

  return (
    <Screen title={name ? `${name}’s call` : 'Call'} detail={note && ago(note.started_at)} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...notes} onRefresh={notes.refresh}>
      {!note && <Empty title="This note isn’t shared with you" detail="It may have been removed, or they stopped sharing their calls." />}
      <Problem text={problem} />
      {open.length > 0 ? (
        <Card tint="yellow">
          <T v="label" tone={color.softOnTint}>What’s needed</T>
          {open.map((n) => <Item key={n.id} onTint left={<Badge name={pictureFor(n.item)} />} title={capital(n.item)} detail={[n.quantity, 'on the family list'].filter(Boolean).join(', ')} />)}
          <Button small title={open.length > 1 ? 'I’ll get them all' : 'I’ll get it'} busy={busy === 'take'} onPress={take} />
          <Button small look="white" title="Send the list to a shop" onPress={() => router.push({ pathname: '/basket', params: { person: note!.person_id } })} />
        </Card>
      ) : note && note.needed.length > 0 && (
        <Card tint="yellow">
          <T v="label" tone={color.softOnTint}>What was needed</T>
          {note.needed.map((n) => <Item key={n} left={<Badge name={pictureFor(n)} />} title={capital(n)} />)}
        </Card>
      )}
      {said && (
        <Card tint={who?.color ?? 'pink'}>
          <T v="label" tone={color.softOnTint}>A message for you</T>
          <T v="lead" style={{ fontSize: 21, lineHeight: 29 }}>“{said.text}”</T>
          <Pair>
            <Button small look="white" icon={speech.playing === path ? 'stop' : 'play'} title={speech.playing === path ? 'Stop' : 'Hear it'} onPress={() => speech.toggle(path)} />
            <Button small title="Send a reply" onPress={() => router.push({ pathname: '/send', params: { to: note!.person_id } })} />
          </Pair>
        </Card>
      )}
      {voice && <Card tint={who?.color} label={`Hear ${name}’s own voice`} onPress={() => router.push({ pathname: '/voice/[id]', params: { id: voice.id } })}><Item onTint left={<Holder icon="play" />} title={`Hear ${name}’s own voice`} detail={voice.title} /></Card>}
      {note && (
        <Card>
          <T v="label" soft>What Pal noted</T>
          <T>{note.summary}</T>
          {kept.map((g) => <Item key={g.id} left={<Badge name="goals" size={48} fill="#E6D3FB" />} title={capital(g.title)} detail={g.streak > 1 ? `${g.streak} days in a row` : 'Done once so far'} />)}
        </Card>
      )}
      {note && <Button look="line" title="Past calls" onPress={() => router.push('/past-calls')} />}
      {note && <T v="small" soft center>{name} chose to share calls with you.</T>}
    </Screen>
  );
}
