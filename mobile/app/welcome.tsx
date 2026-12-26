import { AudioModule } from 'expo-audio';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { drawnFaces, Face, Picture } from '@/components/Picture';
import { Button, Card, Choices, Field, Holder, Item, Note, Problem, RoundButton, s, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction } from '@/hooks/useData';
import { api, Refused } from '@/lib/api';
import { languageName, languages } from '@/lib/languages';
import { color, tint, type Tint } from '@/lib/theme';
import type { Invited } from '@/lib/types';
import { both, phoneNumber } from '@/lib/words';

type Step = 'hello' | 'language' | 'number' | 'code' | 'who' | 'about' | 'mic' | 'ready' | 'invite' | 'join';
type Codes = 'sms' | 'server' | 'off';
type Known = { id: string; name: string; family: string; from: string | null; joined: boolean; color: Tint; picture: string };
const dots: Partial<Record<Step, number>> = { language: 0, number: 1, code: 1, who: 1, about: 2, mic: 3, ready: 4 };
const roles = [['son', 'Son'], ['daughter', 'Daughter'], ['parent', 'Parent'], ['other', 'Someone else']] as const;

export default function Welcome() {
  const { signIn } = useAuth();
  const { busy, problem, run, clear } = useAction();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [path, setPath] = useState<Step[]>(['hello']);
  const [codes, setCodes] = useState<Codes>('off');
  const [phone, setPhone] = useState('');
  const [digits, setDigits] = useState('');
  const [wrong, setWrong] = useState(false);
  const [proof, setProof] = useState('');
  const [known, setKnown] = useState<Known[]>([]);
  const [language, setLanguage] = useState('');
  const [more, setMore] = useState(false);
  const [form, setForm] = useState({ name: '', place: '', role: '', picture: '', family: '' });
  const [token, setToken] = useState('');
  const [invite, setInvite] = useState('');
  const [invited, setInvited] = useState<Invited | null>(null);
  const step = path[path.length - 1];
  const go = (next: Step) => { clear(); setPath((p) => [...p, next]); };
  const back = () => { clear(); setPath((p) => p.slice(0, -1)); };
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => { api.get<{ codes: Codes }>('/signin').then((r) => setCodes(r.codes)).catch(() => {}); }, []);

  const sendCode = () => run('send', async () => {
    setWrong(false);
    const r = await api.post<{ codes: Codes }>('/signin/start', { phone: phoneNumber(phone) });
    setCodes(r.codes);
    setDigits('');
    if (step !== 'code') go('code');
  });
  const check = () => run('check', async () => {
    const r = await api.post<{ proof: string; people: Known[] }>('/signin/check', { phone: phoneNumber(phone), code: digits }).catch((e) => { if (e instanceof Refused && e.status === 422) setWrong(true); throw e; });
    setProof(r.proof);
    setKnown(r.people);
    // The code is used up, so Back goes to the number rather than here.
    clear();
    setPath((p) => [...p.slice(0, -1), r.people.length ? 'who' : 'about']);
  });
  const be = (p: Known) => run(p.id, async () => signIn((await api.post<{ token: string }>('/signin/as', { proof, person_id: p.id })).token));
  const create = () => run('create', async () => {
    const name = form.name.trim();
    const r = await api.post<{ token: string }>('/families', { family: form.family.trim() || `${name}’s family`, name, place: form.place, role: form.role, picture: form.picture, language: language || 'en-IN', proof });
    setToken(r.token);
    setPath(['ready']); // the family exists now, so there is nothing to go back to
  });
  const allow = () => run('mic', async () => { await AudioModule.requestRecordingPermissionsAsync(); });
  const look = () => run('look', async () => { setInvited(await api.post<Invited>('/join/look', { code: invite })); go('join'); });
  const join = () => run('join', async () => signIn((await api.post<{ token: string }>('/join', { code: invite })).token));
  const decline = () => run('decline', async () => { await api.post('/join/decline', { code: invite }); setInvite(''); setPath(['hello']); });

  const page = (body: React.ReactNode, foot: React.ReactNode) => (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.blush, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.header, { minHeight: 56 }]}>
        {path.length > 1 ? <RoundButton icon="back" label="Back" onPress={back} /> : <View style={{ width: 44 }} />}
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessible={dots[step] !== undefined} accessibilityLabel={`Step ${(dots[step] ?? 0) + 1} of 5`}>
          {dots[step] !== undefined && [0, 1, 2, 3, 4].map((i) => <View key={i} style={{ width: i === dots[step] ? 26 : 9, height: 9, borderRadius: 5, backgroundColor: i === dots[step] ? color.ink : color.line }} />)}
        </View>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={[s.content, { flexGrow: 1, gap: 16, paddingBottom: 16 }]} keyboardShouldPersistTaps="handled">{body}</ScrollView>
      <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: insets.bottom + 10, gap: 10, width: '100%', maxWidth: 620, alignSelf: 'center' }}><Problem text={problem} />{foot}</View>
    </KeyboardAvoidingView>
  );
  const title = (words: string, detail?: string) => (
    <View style={{ gap: 6 }}>
      <T v="hero" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 39 }}>{words}</T>
      {detail && <T soft center style={{ fontSize: 18 }}>{detail}</T>}
    </View>
  );

  if (step === 'hello') {
    const w = Math.min(width - 36, 420, (height * 0.42) * (350 / 330));
    return (
      <ScrollView style={{ backgroundColor: color.blush }} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12, paddingHorizontal: 18, gap: 18, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Language you speak: ${languageName(language || 'en-IN')}. Change`} onPress={() => go('language')} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: color.white, borderRadius: 999, minHeight: 44, paddingHorizontal: 16 }}>
          <T v="label">{languageName(language || 'en-IN')}</T><Icon name="down" size={18} />
        </Pressable>
        <Picture name="welcome" width={w} height={w * (330 / 350)} label="Mummie on her keypad phone, talking with Rahul on his smartphone" />
        <View style={{ gap: 10, maxWidth: 340 }}>
          <T v="hero" center accessibilityRole="header">Welcome to Pal</T>
          <T soft center style={{ fontSize: 18 }}>One voice for the whole family. You talk to Pal, and Pal can phone your parents in their own language.</T>
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ gap: 10, width: '100%', maxWidth: 420 }}>
          <Button title="Start your family" onPress={() => go('language')} />
          <Button look="white" title="I was invited" onPress={() => go('invite')} />
        </View>
      </ScrollView>
    );
  }
  if (step === 'language') {
    const order = ['kn-IN', 'hi-IN', 'mr-IN', 'ta-IN', 'te-IN', 'ml-IN', 'bn-IN', 'gu-IN', 'en-IN', 'pa-IN', 'od-IN'];
    const shown = more || ['pa-IN', 'od-IN'].includes(language) ? order : order.slice(0, 9);
    const cell = (key: string, own: string, name: string, on: boolean, press: () => void) => (
      <Pressable key={key} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={press}
        style={({ pressed }) => [{ width: '48.5%', minHeight: 78, borderRadius: 20, borderWidth: 2, borderColor: on ? color.teal : color.white, backgroundColor: on ? tint.green : color.white, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 }, pressed && s.pressed]}>
        <T v="h2" center>{own}</T><T v="tiny" soft center>{name}</T>
      </Pressable>
    );
    return page(
      <>
        {title('Which language do you speak at home?', 'You can mix languages. Pal follows.')}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>
          {shown.map((l) => cell(l, languages.find(([x]) => x === l)![1], languageName(l), language === l, () => setLanguage(l)))}
          {shown.length === 9 && cell('more', 'More', 'Punjabi, Odia', false, () => setMore(true))}
        </View>
        <T v="small" soft center>Pal speaks and writes to you in this language. The app’s own buttons are in English for now.</T>
      </>,
      <Button title="Continue" disabled={!language} onPress={() => (codes === 'off' ? go('about') : go('number'))} />,
    );
  }
  if (step === 'number') {
    return page(
      <>
        <View style={{ alignItems: 'center' }}><Picture name="keypad" width={130} /></View>
        {title('What’s your number?', codes === 'sms' ? 'We’ll send a code by text to check it’s you.' : 'We’ll make a code to check it’s you.')}
        <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" placeholder="+91, then 10 digits" />
      </>,
      <>
        <Button title={codes === 'sms' ? 'Send me the code' : 'Get the code'} busy={busy === 'send'} disabled={!/^\+[1-9]\d{7,14}$/.test(phoneNumber(phone))} onPress={sendCode} />
        <Button look="white" title="Skip this for now" onPress={() => { setProof(''); go('about'); }} />
        <T v="small" soft center>No password to remember. You can sign in on a new phone with your number.</T>
      </>,
    );
  }
  if (step === 'code') {
    return page(
      <>
        {wrong ? title('That code didn’t match', codes === 'sms' ? 'Check the text message and try once more.' : 'Check the window where the server runs, and try once more.') : title('Enter the code', codes === 'sms' ? `Sent to ${phoneNumber(phone)}` : 'Text messages aren’t set up on this server yet, so the code is in the window where the server runs.')}
        <View>
          <View style={{ flexDirection: 'row', gap: 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i} style={{ flex: 1, height: 64, borderRadius: 16, backgroundColor: color.white, borderWidth: 2, borderColor: wrong ? color.coralDeep : i === digits.length ? color.teal : color.line, alignItems: 'center', justifyContent: 'center' }}><T v="big" maxFontSizeMultiplier={1.1}>{digits[i] ?? ''}</T></View>
            ))}
          </View>
          <TextInput accessibilityLabel="Code" autoFocus value={digits} onChangeText={(t) => { setWrong(false); clear(); setDigits(t.replace(/\D/g, '').slice(0, 6)); }} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" caretHidden style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, color: 'transparent', opacity: 0.02 }} />
        </View>
        {wrong ? (
          <>
            <Button look="white" title="Clear and type again" onPress={() => { setWrong(false); clear(); setDigits(''); }} />
            <Button look="white" title="Send a new code" busy={busy === 'send'} onPress={sendCode} />
            <Pressable accessibilityRole="button" onPress={() => { setWrong(false); setDigits(''); back(); }} style={{ minHeight: 44, justifyContent: 'center' }}><T v="label" center tone={color.coralDeep}>My number is wrong</T></Pressable>
          </>
        ) : <Pressable accessibilityRole="button" onPress={sendCode} disabled={!!busy} style={{ minHeight: 44, justifyContent: 'center' }}><T v="label" center tone={color.coralDeep}>{busy === 'send' ? 'Sending…' : 'Send it again'}</T></Pressable>}
      </>,
      <Button title={wrong ? 'Try again' : 'Continue'} busy={busy === 'check'} disabled={digits.length < 6} onPress={check} />,
    );
  }
  if (step === 'who') {
    return page(
      <>
        {title(known.length === 1 ? `Are you ${known[0].name}?` : 'Which one is you?', 'This number is already on Pal')}
        {known.map((p) => (
          <Card key={p.id} label={`${p.name}, ${p.family}`} onPress={() => be(p)}>
            <Item big left={<Face name={p.name} picture={p.picture} color={p.color} />} title={p.name} detail={p.joined ? p.family : `${p.from ?? 'Someone'} invited you to ${p.family}`} right={<Icon name="next" size={20} />} />
          </Card>
        ))}
      </>,
      <Button look="white" title="Start a new family instead" onPress={() => go('about')} />,
    );
  }
  if (step === 'about') {
    const face = form.name.trim() || form.picture ? <Face name={form.name.trim() || 'P'} picture={form.picture} color="blue" size={112} ring={5} /> : <Holder icon="family" size={112} />;
    const next = () => { const at = drawnFaces.indexOf(form.picture as (typeof drawnFaces)[number]); set('picture')(at + 1 < drawnFaces.length ? drawnFaces[at + 1] : ''); };
    return page(
      <>
        {title('What does your family call you?')}
        <View style={{ alignItems: 'center', gap: 10 }}>{face}<Button small look="white" icon="camera" title="Change picture" onPress={next} /></View>
        <Field label="Your name" value={form.name} onChangeText={set('name')} placeholder="Rahul" />
        <Field label="Where you live" value={form.place} onChangeText={set('place')} placeholder="Bengaluru" />
        <Choices label="In this family you are the" options={roles} value={form.role as 'son'} onChange={set('role')} />
        <Field label="What to call your family on Pal" value={form.family} onChangeText={set('family')} placeholder={form.name.trim() ? `${form.name.trim()}’s family` : 'Our family'} />
      </>,
      <Button title="Continue" disabled={!form.name.trim()} onPress={() => go('mic')} />,
    );
  }
  if (step === 'mic') {
    const done = async (ask: boolean) => { if (ask) await allow(); create(); };
    return page(
      <>
        <View style={{ alignItems: 'center', paddingVertical: 28 }}>
          <View style={{ width: 222, height: 222, borderRadius: 111, backgroundColor: color.halo, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 190, height: 190, borderRadius: 95, backgroundColor: color.coral, alignItems: 'center', justifyContent: 'center' }}><Icon name="mic" size={84} tone={color.white} width={1.8} /></View>
          </View>
        </View>
        {title('Let Pal hear you', 'Pal listens only after you tap the button, and stops when you’re done.')}
        <Card><Item left={<Holder icon="lock" fill={tint.lavender} />} title="Your phone will ask you too" detail="You can turn the microphone off any time." /></Card>
      </>,
      <>
        <Button title="Allow the microphone" busy={busy === 'mic' || busy === 'create'} onPress={() => done(true)} />
        <Button look="white" title="I’ll type for now" disabled={!!busy} onPress={() => done(false)} />
      </>,
    );
  }
  const together = <View style={{ alignItems: 'center' }}><Picture name="together" width={Math.min(width - 36, 420)} height={Math.min(width - 36, 420) * (220 / 350)} /></View>;
  if (step === 'ready') {
    return page(
      <>
        {together}
        {title('Now bring your parents in', 'They don’t need this app. Pal phones them and asks if they’d like to join.')}
        <Card><Item left={<Face name="Mummie" color="pink" />} title="Start with one person" detail="You need their name, number and language." /></Card>
      </>,
      <>
        <Button title="Add my parents" busy={busy === 'in'} onPress={() => run('in', () => signIn(token, '/family/invite'))} />
        <Button look="white" title="Look around first" disabled={!!busy} onPress={() => run('look', () => signIn(token))} />
      </>,
    );
  }
  if (step === 'join' && invited) {
    const others = invited.people.filter((p) => p.name !== invited.from?.name).map((p) => p.name);
    return page(
      <>
        {together}
        {title(invited.from ? `${invited.from.name} invited you` : 'You’re invited', `to ${invited.family} on Pal${others.length ? `, with ${both(others)}` : ''}.`)}
        <Card>
          <T v="strong" style={{ fontSize: 18 }}>You decide what they see</T>
          <Item left={<Holder icon="check" size={40} fill={tint.green} />} title="Your name and city" detail="Shown to the family" />
          <Item left={<Holder icon="lock" size={40} fill={tint.lavender} />} title="Everything else about you" detail="Stays private until you share it" />
        </Card>
      </>,
      <>
        <Button title="Join the family" busy={busy === 'join'} onPress={join} />
        <Button look="white" title="No, thank you" busy={busy === 'decline'} onPress={decline} />
      </>,
    );
  }
  return page(
    <>
      {title('Your invite code', 'From whoever asked you to join')}
      <Field label="Invite code" value={invite} onChangeText={setInvite} autoFocus autoCapitalize="characters" autoCorrect={false} returnKeyType="go" onSubmitEditing={look} />
      {codes !== 'off' && <Note tint="blue" icon="phone" title="Lost the code?" detail="Use the mobile number your family has for you." onPress={() => go('number')} />}
    </>,
    <Button title="Continue" busy={busy === 'look'} disabled={!invite.trim()} onPress={look} />,
  );
}
