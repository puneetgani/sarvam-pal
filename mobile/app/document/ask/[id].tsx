import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Original } from '@/components/Original';
import { Picture } from '@/components/Picture';
import { Button, Card, Empty, Heading, Holder, Item, Note, Problem, RoundButton, Screen, T } from '@/components/ui';
import { VoiceLine } from '@/components/VoiceLine';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { useRecorder, wordsIn } from '@/hooks/useRecorder';
import { useSpeech } from '@/hooks/useSpeech';
import { api } from '@/lib/api';
import { paperName } from '@/lib/health';
import { color, fontFor, tint } from '@/lib/theme';
import type { Answer, Doc, PaperPlan } from '@/lib/types';
import { paperDate } from '@/lib/when';
import { both, quiet } from '@/lib/words';

const starters: Record<Doc['kind'], string[]> = {
  discharge: ['What was done, in simple words?', 'What should be avoided for now?', 'When is the next visit?'],
  prescription: ['What is each medicine for?', 'How long does each one go on?', 'What should we ask the doctor?'],
  report: ['What does this mean, in simple words?', 'Which results are outside the usual?', 'What should we ask the doctor?'],
};
/** A row of a printed table reads better with commas. */
const printed = (quote: string) => `“${quote.replace(/\s*\|\s*/g, ', ')}”`;

/** Pal explains a paper, points out what needs care, and answers questions from it. */
export default function AskPaper() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const doc = useData<Doc>(`/documents/${id}`, 4000);
  const d = doc.data;
  const r = d?.result;
  const chat = useData<Answer[]>(`/documents/${id}/chat`);
  const plan = useData<PaperPlan>(r && d.kind !== 'report' ? `/documents/${id}/plan` : null);
  const { find } = useFamily();
  const { busy, problem, run } = useAction();
  const speech = useSpeech();
  const rec = useRecorder();
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState<string | null>(null);
  const [asked, setAsked] = useState(false); // stay at the top until the first question
  const [original, setOriginal] = useState(false);
  const who = find(d?.person_id);
  const name = who?.me ? 'you' : who?.name ?? 'them';

  const ask = (question: string) => run('ask', async () => {
    const q = question.trim();
    if (!q) return;
    setAsked(true);
    setWaiting(q);
    setText('');
    try {
      const answer = await api.post<Answer>(`/documents/${id}/chat`, { text: q });
      chat.replace([...(chat.data ?? []), answer]);
    } catch (e) {
      setText(q);
      throw e;
    } finally {
      setWaiting(null);
    }
  });
  const speak = () => run('say', async () => {
    if (!rec.recording) { await rec.start(); return; }
    setText((await wordsIn(await rec.stop())).text);
  });

  const missing = plan.data?.not_on_paper ?? [];
  const unlisted = (plan.data?.done ? [] : plan.data?.medicines ?? []).filter((m) => m.goes_on && !m.on_list).map((m) => m.name);
  const off = r?.readings.filter((x) => x.side) ?? [];
  const explain = `/documents/${id}/speech`;

  return (
    <Screen bar={false} title={r ? quiet(d.title) || paperName[d.kind] : 'Your paper'} detail={r ? [who?.me ? 'You' : who?.name, r.date && `dated ${paperDate(r.date)}`].filter(Boolean).join(', ') : undefined}
      startAtEnd={asked} {...doc}
      right={d && d.pages > 0 && <Pressable accessibilityRole="button" accessibilityLabel="See the original paper" onPress={() => setOriginal(true)}><Picture name="report" width={50} /></Pressable>}
      footer={r && (
        <View style={a.dock}>
          <Problem text={problem} />
          {rec.recording && <View style={{ alignItems: 'center' }}><VoiceLine level={rec.level} /></View>}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
            <TextInput accessibilityLabel="Your question" placeholder={rec.recording ? 'Listening…' : 'Ask about this paper'} placeholderTextColor={color.hint} value={text} onChangeText={setText} editable={!rec.recording} maxLength={500} multiline style={[a.input, { fontFamily: fontFor(text, 'SemiBold') }]} />
            {text.trim() && !rec.recording ? <RoundButton size={52} icon="send" label="Ask" fill={color.teal} tone={color.white} busy={busy === 'ask'} onPress={() => ask(text)} />
              : <RoundButton size={52} icon={rec.recording ? 'stop' : 'mic'} label={rec.recording ? 'Stop' : 'Say your question'} fill={color.teal} tone={color.white} busy={busy === 'say' && !rec.recording} onPress={speak} />}
          </View>
        </View>
      )}>
      {d?.status === 'reading' && <><T v="lead">Pal is reading it. This takes about half a minute.</T><ActivityIndicator color={color.coral} style={{ marginTop: 20 }} /></>}
      {d?.status === 'failed' && <Empty title="Pal couldn’t read this" detail={d.error} />}
      {r && d && (
        <>
          <T v="lead">{r.explanation}</T>
          <Button small look="line" icon={speech.playing === explain ? 'stop' : 'hear'} title={speech.playing === explain ? 'Stop' : 'Hear it'} onPress={() => speech.toggle(explain)} style={{ alignSelf: 'flex-start' }} />

          {r.warnings.length > 0 && (
            <Card style={{ backgroundColor: color.alarm }}>
              <T v="strong" style={{ fontSize: 18 }}>The paper says to get help at once for</T>
              {r.warnings.map((w) => <View key={w} style={{ flexDirection: 'row', gap: 10 }}><View style={a.dot} /><T v="said" style={{ flex: 1 }}>{w}</T></View>)}
              <Button small look="white" icon="phone" title="Call 112" onPress={() => Linking.openURL('tel:112')} style={{ alignSelf: 'flex-start' }} />
            </Card>
          )}

          {(r.concerns.length > 0 || off.length > 0 || missing.length > 0 || unlisted.length > 0) && <Heading>Needs care</Heading>}
          {(missing.length > 0 || unlisted.length > 0) && (
            <Card tint="yellow">
              <Item onTint left={<Holder art="pills" />} title="The medicines don’t match" detail="Ask the doctor before anyone changes anything." />
              {missing.length > 0 && <T v="said">{both(missing)} {missing.length > 1 ? 'are' : 'is'} on Pal’s list, but not on this paper.</T>}
              {unlisted.length > 0 && <T v="said">The paper says to continue {both(unlisted)}, but Pal’s list doesn’t have {unlisted.length > 1 ? 'them' : 'it'}.</T>}
            </Card>
          )}
          {r.concerns.map((c) => (
            <Card key={c.title + c.quote} tint="yellow" style={{ gap: 6 }}>
              <T v="strong" style={{ fontSize: 18 }}>{c.title}</T>
              <T>{c.why}</T>
              <T v="small" tone={color.softOnTint}>On the paper: {printed(c.quote)}</T>
            </Card>
          ))}
          {off.map((x) => (
            <Card key={x.name} tint="pink" style={{ gap: 6 }}>
              <T v="strong" style={{ fontSize: 18 }}>{x.name}: {x.value}</T>
              <T>{x.about}</T>
              <T v="small" tone={color.softOnTint}>{x.side === 'low' ? 'Below' : 'Above'} the usual on this report: {x.usual}</T>
            </Card>
          ))}

          {d.kind === 'discharge' && (d.planned
            ? <Note icon="check" title="The plan is in place" detail="Medicines, visits and care" onPress={() => router.push({ pathname: '/health', params: { person: d.person_id } })} />
            : <Button icon="month" title={`Set up ${who?.me ? 'your' : `${name}’s`} plan`} onPress={() => router.push({ pathname: '/document/plan/[id]', params: { id } })} />)}
          {d.kind !== 'discharge' && <Button look="line" title="See everything Pal read" onPress={() => router.push({ pathname: '/document/[id]', params: { id } })} />}

          <Heading>Ask about this paper</Heading>
          {!chat.data?.length && !waiting && (
            <View style={{ gap: 8, alignItems: 'flex-start' }}>
              {starters[d.kind].map((q) => <Button key={q} small look="white" title={q} onPress={() => ask(q)} />)}
            </View>
          )}
          {chat.data?.map((x) => {
            const path = `/documents/${id}/chat/${x.id}/speech`;
            const on = speech.playing === path;
            return (
              <View key={x.id} style={{ gap: 10 }}>
                <View style={[a.bubble, a.mine]}><T v="said">{x.question}</T></View>
                {!!x.warning && (
                  <Card style={{ backgroundColor: color.alarm }}>
                    <Item onTint left={<Holder icon="bell" tone={color.coralDeep} />} title="The paper lists this as a warning sign" detail={x.warning} />
                    <Button small icon="phone" title="Call 112" onPress={() => Linking.openURL('tel:112')} style={{ alignSelf: 'flex-start' }} />
                  </Card>
                )}
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                  <View style={[a.bubble, a.pal]}>
                    <T v="said">{x.answer}</T>
                    {x.quotes.map((q) => <T key={q} v="small" soft>On the paper: {printed(q)}</T>)}
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel={on ? 'Stop' : 'Hear this answer'} onPress={() => speech.toggle(path)} hitSlop={6} style={{ width: 36, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name={on ? 'stop' : 'hear'} size={22} tone={color.soft} /></Pressable>
                </View>
              </View>
            );
          })}
          {waiting && (
            <View style={{ gap: 10 }} accessibilityLiveRegion="polite">
              <View style={[a.bubble, a.mine]}><T v="said">{waiting}</T></View>
              <View style={[a.bubble, a.pal]}><T v="said" soft>Looking at the paper…</T></View>
            </View>
          )}
          <T v="small" soft center>Pal answers from this paper and can be wrong. Only the doctor diagnoses. Nobody else sees your questions.</T>
          <Original doc={d} open={original} onClose={() => setOriginal(false)} />
        </>
      )}
    </Screen>
  );
}

const a = StyleSheet.create({
  dock: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 34, gap: 8, width: '100%', maxWidth: 620, alignSelf: 'center' },
  input: { flex: 1, minHeight: 52, maxHeight: 130, borderWidth: 1.5, borderColor: color.line, borderRadius: 26, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 14, fontSize: 18, color: color.ink, backgroundColor: color.white },
  bubble: { maxWidth: '86%', borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
  mine: { alignSelf: 'flex-end', backgroundColor: tint.blue, borderBottomRightRadius: 6 },
  pal: { flexShrink: 1, alignSelf: 'flex-start', backgroundColor: color.white, borderBottomLeftRadius: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8, backgroundColor: color.coralDeep },
});
