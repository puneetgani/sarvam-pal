import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';

import { Face } from '@/components/Picture';
import { Button, Card, Choices, Empty, Holder, Item, Problem, RoundButton, s, Screen, T, Toggles } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Trust } from '@/lib/types';

/** Who hears at once if someone is hurt, and whether Pal may ring their phones. */
export default function TrustedPeople() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const trust = useData<Trust>(`/family/${id}/trust`);
  const { people, find } = useFamily();
  const { busy, problem, run } = useAction();
  const [change, setChange] = useState<Partial<Trust>>({});
  const x = trust.data && { ...trust.data, ...change };
  const who = find(id);
  const you = who?.me;
  const rest = people.filter((p) => p.id !== id && !x?.people.includes(p.id));
  const put = (c: Partial<Trust>) => setChange({ ...change, ...c });
  const up = (i: number) => { const p = [...x!.people]; [p[i - 1], p[i]] = [p[i], p[i - 1]]; put({ people: p }); };
  const save = () => run('save', async () => { await api.put(`/family/${id}/trust`, { people: x!.people, wait: x!.wait, ring: x!.ring }); router.back(); });
  return (
    <Screen title={you ? 'If you need help' : `If ${who?.name ?? 'they'} needs help`} detail={x?.ring ? 'Pal rings one after another' : 'Pal shows it in their app at once'} right={who && <Face name={who.name} picture={who.picture} color={who.color} />} {...trust} onRefresh={trust.refresh}>
      {x && (
        <>
          {!x.people.length && <Empty title="Nobody chosen yet" detail="Pick who should hear at once." />}
          {x.people.length > 0 && (
            <Card style={{ paddingVertical: 4, gap: 0 }}>
              {x.people.map((pid, i) => {
                const p = find(pid);
                return p && (
                  <View key={pid} style={[s.listRow, { flexDirection: 'row', alignItems: 'center', gap: 12 }, i < x.people.length - 1 && s.ruled]}>
                    <T v="title" style={{ width: 22, textAlign: 'center' }}>{i + 1}</T>
                    <View style={{ flex: 1 }}><Item left={<Face name={p.name} picture={p.picture} color={p.color} size={46} />} title={p.me ? 'You' : p.name} detail={p.joined ? (x.ring ? (p.has_phone ? 'In the app, and by phone' : 'In the app. No number to ring.') : 'In the app') : x.ring && p.has_phone ? 'By phone' : 'Only hears if Pal may ring'} /></View>
                    {x.can_change && i > 0 && <View style={{ transform: [{ rotate: '180deg' }] }}><RoundButton icon="down" size={40} fill={color.page} label={`Move ${p.name} up`} onPress={() => up(i)} /></View>}
                    {x.can_change && <RoundButton icon="close" size={40} fill={color.page} label={`Take ${p.name} off`} onPress={() => put({ people: x.people.filter((q) => q !== pid) })} />}
                  </View>
                );
              })}
            </Card>
          )}
          {x.can_change && rest.length > 0 && <Choices label="Add" options={rest.map((p) => [p.id, p.me ? 'Me' : p.name] as const)} value="" onChange={(v) => put({ people: [...x.people, v] })} />}
          {x.can_change && <Button look="line" icon="plus" title="Add a neighbour or relative" onPress={() => router.push('/family/invite')} />}
          <Toggles items={[{ key: 'ring', title: 'Ring their phones too', detail: x.can_ring ? 'One after another until someone says they’re going. Paid calls, even at night. Only people who said yes to calls.' : 'Phone calls aren’t set up on this server yet.', on: x.ring, disabled: !x.can_change || !x.can_ring, onChange: (ring) => put({ ring }) }]} />
          {x.ring && <Choices label="How long before the next person?" options={[['30', '30 seconds'], ['60', '1 minute'], ['120', '2 minutes']]} value={String(x.wait)} onChange={(v) => x.can_change && put({ wait: Number(v) })} />}
          <Card style={{ backgroundColor: color.alarm }}><Item left={<Holder icon="phone" />} title="Pal can’t call an ambulance" detail="It tells them to ring 112, and shows you the number." /></Card>
          <Problem text={problem} />
          {x.can_change ? <Button title="Save" busy={busy === 'save'} disabled={!Object.keys(change).length} onPress={save} /> : <T v="small" soft center>Only {who?.name} can change this.</T>}
        </>
      )}
    </Screen>
  );
}
