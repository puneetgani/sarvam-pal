import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Share, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { Button, Card, Empty, Field, Holder, Pair, Problem, RoundButton, Rows, Screen, Sheet, T } from '@/components/ui';
import { When } from '@/components/When';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Pressure } from '@/lib/types';
import { ago, clock, isoDay, shortDay } from '@/lib/when';

const H = 120;

/** The upper number of the last reading on each of the last seven days. Days without one stay empty. */
function Upper({ readings }: { readings: Pressure[] }) {
  const { width } = useWindowDimensions();
  const w = Math.min(width, 620) - 68;
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + i));
  const points = days.flatMap((d, i) => { const r = readings.find((x) => isoDay(new Date(x.at)) === isoDay(d)); return r ? [{ i, v: r.upper }] : []; });
  const low = Math.min(...points.map((p) => p.v)) - 8;
  const high = Math.max(...points.map((p) => p.v)) + 8;
  const x = (i: number) => (w / 7) * (i + 0.5);
  const y = (v: number) => H - 10 - ((v - low) / (high - low)) * (H - 40);
  return (
    <View accessible accessibilityLabel={`Upper number: ${points.map((p) => `${days[p.i].toLocaleDateString('en-IN', { weekday: 'long' })} ${p.v}`).join(', ')}`}>
      <View style={{ height: H }}>
        <Svg width={w} height={H}>
          {[0.35, 0.65, 0.95].map((f) => <Line key={f} x1={0} x2={w} y1={H * f} y2={H * f} stroke={color.rule} strokeWidth={1.5} />)}
          <Polyline points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(' ')} fill="none" stroke={color.teal} strokeWidth={3} />
          {points.map((p) => <Circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={5.5} fill={color.teal} stroke={color.white} strokeWidth={2} />)}
        </Svg>
        {points.map((p) => <T key={p.i} v="tiny" center allowFontScaling={false} style={{ position: 'absolute', width: 44, left: x(p.i) - 22, top: y(p.v) - 28 }}>{p.v}</T>)}
      </View>
      <View style={{ flexDirection: 'row' }}>{days.map((d) => <T key={isoDay(d)} v="tiny" soft center allowFontScaling={false} style={{ flex: 1 }}>{d.toLocaleDateString('en-IN', { weekday: 'short' })}</T>)}</View>
    </View>
  );
}

export default function BpAtHome() {
  const { person: id } = useLocalSearchParams<{ person: string }>();
  const bp = useData<{ readings: Pressure[]; note: string }>(`/health/${id}/bp`);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const [form, setForm] = useState<{ upper: string; lower: string; at: Date } | null>(null);
  const who = find(id);
  const name = who && !who.me ? who.name : null;
  const all = bp.data?.readings ?? [];
  const last = all[0];
  const recent = all.filter((r) => Date.now() - new Date(r.at).getTime() < 7 * 86400000);
  const high = !!last && (last.upper >= 180 || last.lower >= 120);
  const save = () => run('save', async () => { bp.replace(await api.post(`/health/${id}/bp`, { upper: Number(form!.upper), lower: Number(form!.lower), at: form!.at.toISOString() })); setForm(null); });
  const remove = (r: Pressure) => Alert.alert(`Remove ${r.upper} / ${r.lower}?`, undefined, [{ text: 'Keep', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => run(r.id, async () => bp.replace(await api.delete(`/bp/${r.id}`))) }]);
  const send = () => Share.share({ message: `${name ?? 'My'}${name ? '’s' : ''} BP at home:\n${all.slice(0, 20).map((r) => `${shortDay(r.at)}, ${clock(r.at)}: ${r.upper} / ${r.lower}`).join('\n')}` });
  return (
    <Screen title="BP at home" detail={name ? `${name} reads, Pal writes it down` : 'You read, Pal writes it down'} right={<Holder art="bp" fill={tint.pink} size={52} />} {...bp} onRefresh={bp.refresh}>
      {last ? <Card tint="blue" style={{ gap: 2 }}><T v="label" tone={color.softOnTint}>{ago(last.at)}</T><T accessibilityLabel={`${last.upper} over ${last.lower}`} style={{ fontSize: 44, lineHeight: 52, fontFamily: 'Urbanist-ExtraBold' }}>{last.upper} / {last.lower}</T></Card>
        : <Empty title="No readings yet" detail={`Add one, or ${name ?? 'you'} can read it out on a call: “Pal, my BP is 130 over 82.”`} />}
      {recent.length > 1 && <Card><T v="label" soft>Upper number, last 7 days</T><Upper readings={recent} /></Card>}
      {last && <Card tint={high ? undefined : 'yellow'} style={high && { backgroundColor: color.alarm }}><T v="label" tone={color.softOnTint}>Pal’s note</T><T v="lead">{bp.data!.note}</T></Card>}
      <Problem text={form ? null : problem} />
      <Pair><Button icon="plus" title="Add a reading" onPress={() => setForm({ upper: '', lower: '', at: new Date() })} />{last ? <Button look="line" title="Send to doctor" onPress={send} /> : null}</Pair>
      {all.length > 1 && <Rows items={all.slice(0, 10).map((r) => ({ key: r.id, title: `${r.upper} / ${r.lower}`, detail: `${shortDay(r.at)}, ${clock(r.at)}`, right: <RoundButton icon="close" size={34} label={`Remove ${r.upper} over ${r.lower}`} busy={busy === r.id} onPress={() => remove(r)} /> }))} />}
      <T v="small" soft center>Pal writes it down. Only the doctor decides what it means.</T>
      <Sheet title="Add a reading" open={!!form} onClose={() => setForm(null)}>
        {form && (
          <>
            <Pair><Field label="Upper number" value={form.upper} onChangeText={(t) => setForm({ ...form, upper: t.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" placeholder="130" autoFocus /><Field label="Lower number" value={form.lower} onChangeText={(t) => setForm({ ...form, lower: t.replace(/\D/g, '').slice(0, 3) })} keyboardType="number-pad" placeholder="82" /></Pair>
            <When label="When was it?" value={form.at} onChange={(at) => setForm({ ...form, at })} />
            <Problem text={problem} />
            <Button title="Save" busy={busy === 'save'} disabled={!form.upper || !form.lower} onPress={save} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
