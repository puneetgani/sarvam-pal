import { useRouter } from 'expo-router';
import React, { useRef } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet, Switch,
  Text, TextInput, TextInputProps, TextProps, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomBar } from '@/components/BottomBar';
import { Icon, type IconName } from '@/components/Icon';
import { Picture } from '@/components/Picture';
import { useLook } from '@/hooks/useLook';
import { OFFLINE } from '@/lib/api';
import type { Art } from '@/lib/art';
import { color, fontFor, tint, type Tint, type Type, type as scale } from '@/lib/theme';

const plain = (node: React.ReactNode): string => (Array.isArray(node) ? node.map(plain).join('') : typeof node === 'string' ? node : '');

export function T({ v = 'body', soft, tone, center, style, ...rest }: TextProps & { v?: Type; soft?: boolean; tone?: string; center?: boolean }) {
  const look = useLook();
  const [size, line, weight] = scale[v];
  // Bigger words from the app's own setting, on top of the phone's.
  const big = size > 24 ? 1 + (look.size - 1) / 2 : look.size;
  const given = StyleSheet.flatten(style) ?? {};
  const sized = look.size === 1 ? null : { fontSize: (given.fontSize ?? size) * big, lineHeight: (given.lineHeight ?? line) * big };
  const quiet = soft || tone === color.soft || tone === color.softOnTint;
  const words = plain(rest.children);
  // Indian scripts reach further above and below the line. Our two fonts for them are 1.7 times as tall as their size.
  const tall = /[\u0900-\u097F\u0C80-\u0CFF]/.test(words) ? 1.7 : /[\u0980-\u0D7F]/.test(words) ? 1.45 : 0;
  return (
    <Text
      maxFontSizeMultiplier={size > 24 ? 1.3 : undefined}
      {...rest}
      style={[{ fontFamily: fontFor(words, weight), fontSize: size, lineHeight: tall ? Math.ceil(size * tall) : line, letterSpacing: size > 24 ? -size * 0.02 : 0, color: look.strong && quiet ? color.ink : tone ?? (soft ? color.soft : color.ink), textAlign: center ? 'center' : undefined }, style, sized && { fontSize: sized.fontSize, lineHeight: tall ? Math.ceil(sized.fontSize * tall) : sized.lineHeight }]}
    />
  );
}

export function Card({ tint: t, children, style, onPress, label }: { tint?: Tint; children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  const { strong } = useLook();
  const look = [s.card, { backgroundColor: t ? tint[t] : color.white }, strong && s.edge, style];
  if (!onPress) return <View style={look}>{children}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [look, pressed && s.pressed]}>{children}</Pressable>;
}

/** A picture, a title and a line under it. The shape most of Pal is made of. */
export function Item({ left, title, detail, right, onTint, big }: { left?: React.ReactNode; title: string; detail?: string; right?: React.ReactNode; onTint?: boolean; big?: boolean }) {
  return (
    <View style={s.row}>
      {left}
      <View style={{ flex: 1 }}>
        <T v="strong" style={big && { fontSize: 18 }}>{title}</T>
        {!!detail && <T v="small" tone={onTint ? color.softOnTint : color.soft}>{detail}</T>}
      </View>
      {right}
    </View>
  );
}

/** Says there is nothing here yet, and what to do about it. */
export function Empty({ title, detail }: { title: string; detail: string }) {
  return <Card><Item title={title} detail={detail} /></Card>;
}

export function Button({ title, onPress, look = 'main', small, icon, busy, disabled, tone, style, label }: {
  title: string; onPress: () => void; look?: 'main' | 'white' | 'line'; small?: boolean; icon?: IconName; busy?: boolean; disabled?: boolean; tone?: string; style?: StyleProp<ViewStyle>; label?: string;
}) {
  const { strong } = useLook();
  const ink = tone ?? (look === 'main' ? color.white : color.ink);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.button, small && s.buttonSmall, { backgroundColor: look === 'main' ? color.teal : color.white }, look === 'line' && s.outlined, strong && look !== 'main' && s.edge, pressed && s.pressed, disabled && { opacity: 0.45 }, style]}
    >
      {busy ? <ActivityIndicator color={ink} /> : (
        <>
          {icon && <Icon name={icon} size={20} tone={ink} />}
          <T v={small ? 'label' : 'strong'} tone={ink} center style={{ flexShrink: 1 }}>{title}</T>
        </>
      )}
    </Pressable>
  );
}

export function RoundButton({ icon, label, onPress, fill = color.white, tone, size = 44, busy }: { icon: IconName; label: string; onPress: () => void; fill?: string; tone?: string; size?: number; busy?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress} hitSlop={4}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }, pressed && s.pressed]}>
      {busy ? <ActivityIndicator color={tone ?? color.ink} /> : <Icon name={icon} size={Math.round(size * 0.5)} tone={tone} />}
    </Pressable>
  );
}

/** Pick one or more. */
export function Choices<V extends string>({ label, options, value, onChange }: { label?: string; options: readonly (readonly [V, string])[]; value: V | V[]; onChange: (v: V) => void }) {
  const { strong } = useLook();
  return (
    <View style={{ gap: 8 }}>
      {label && <T v="label">{label}</T>}
      <View style={s.wrap}>
        {options.map(([v, name]) => {
          const on = Array.isArray(value) ? value.includes(v) : value === v;
          return (
            <Pressable key={v} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }} onPress={() => onChange(v)}
              style={({ pressed }) => [s.choice, strong && s.edge, on && { backgroundColor: color.teal, borderColor: color.teal }, pressed && s.pressed]}>
              <T v="label" tone={on ? color.white : color.ink}>{name}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  const { strong, size } = useLook();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor={color.hint} {...rest} style={[s.input, { fontFamily: fontFor(rest.value ?? '', 'SemiBold'), fontSize: 18 * size }, strong && s.edge, rest.multiline && { textAlignVertical: 'top' }, style]} />
    </View>
  );
}

export function Problem({ text }: { text: string | null }) {
  return text ? <T v="label" tone={color.coralDeep} accessibilityLiveRegion="polite">{text}</T> : null;
}

export function Heading({ children }: { children: string }) {
  return <T v="h2" accessibilityRole="header">{children}</T>;
}

/** The quiet line that says the same thing can be done by talking. */
export function OrSay({ children }: { children: string }) {
  return <T v="small" soft center>{children}</T>;
}

export function Header({ title, detail, right, onBack }: { title: string; detail?: string; right?: React.ReactNode; onBack?: () => void }) {
  const router = useRouter();
  return (
    <View style={s.header}>
      <RoundButton icon="back" label="Back" onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      <View style={{ flex: 1 }}>
        <T v="title" accessibilityRole="header">{title}</T>
        {!!detail && <T v="small" soft>{detail}</T>}
      </View>
      {right}
    </View>
  );
}

export function Screen({ title = '', detail, right, tone = color.page, children, refreshing = false, onRefresh, loading, error, footer, startAtEnd, bar = true }: {
  title?: string; detail?: string; right?: React.ReactNode; tone?: string; children?: React.ReactNode; refreshing?: boolean; onRefresh?: () => void; loading?: boolean; error?: string | null;
  footer?: React.ReactNode; startAtEnd?: boolean; bar?: boolean;
}) {
  const scroll = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.screen, { paddingTop: insets.top, backgroundColor: tone }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Header title={title} detail={detail} right={right} />
        <ScrollView
          ref={scroll} onContentSizeChange={startAtEnd ? () => scroll.current?.scrollToEnd({ animated: false }) : undefined}
          contentContainerStyle={[s.content, { paddingBottom: footer ? 16 : bar ? 48 : insets.bottom + 24 }]} keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.coral} /> : undefined}
        >
          {loading ? <ActivityIndicator color={color.coral} style={{ marginTop: 40 }} />
            : error === OFFLINE ? <Offline onRetry={onRefresh} /> : error ? <><Empty title="This didn’t load" detail={error} />{onRefresh && <Button look="line" title="Try again" onPress={onRefresh} />}</>
              : children}
        </ScrollView>
        {!loading && !error && footer}
        {bar && <BottomBar />}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Shown in place of a page that needs the internet. */
function Offline({ onRetry }: { onRetry?: () => void }) {
  const router = useRouter();
  return (
    <>
      <View style={{ alignItems: 'center' }}><Picture name="offline" width={260} height={191} /></View>
      <T v="hero" center style={{ fontSize: 30, lineHeight: 38 }} accessibilityRole="header">You’re not connected</T>
      <T soft center style={{ fontSize: 18 }}>Check your internet. You can still record a message for the family.</T>
      <Card><Item left={<Holder icon="mic" fill={tint.blue} />} title="Say it now, Pal sends it later" detail="It stays on this phone until you’re back." /></Card>
      <Button title="Record for later" onPress={() => router.push({ pathname: '/record', params: { later: '1' } })} />
      {onRetry && <Button look="line" title="Try again" onPress={onRetry} />}
    </>
  );
}

/** A round place for an icon or a small picture. */
export function Holder({ icon, art, fill = color.white, size = 48, tone }: { icon?: IconName; art?: Art; fill?: string; size?: number; tone?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
      {art ? <Picture name={art} width={Math.round(size * 0.74)} /> : icon && <Icon name={icon} size={Math.round(size * 0.46)} tone={tone} />}
    </View>
  );
}

/** One white card of things to open. A row without `onPress` only tells you something. */
export function Rows({ items }: { items: { key: string; left?: React.ReactNode; title: string; detail?: string; right?: React.ReactNode; onPress?: () => void }[] }) {
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      {items.map((r, i) => (
        <Pressable key={r.key} disabled={!r.onPress} accessibilityRole={r.onPress ? 'button' : undefined} accessibilityLabel={[r.title, r.detail].filter(Boolean).join('. ')} onPress={r.onPress}
          style={({ pressed }) => [s.listRow, i < items.length - 1 && s.ruled, pressed && { opacity: 0.6 }]}>
          <Item left={r.left} title={r.title} detail={r.detail} right={r.right ?? (r.onPress && <Icon name="next" size={20} />)} />
        </Pressable>
      ))}
    </Card>
  );
}

/** What it is on the left, the answer on the right. */
export function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <Card style={{ paddingVertical: 2, gap: 0 }}>
      {rows.map(([k, v], i) => (
        <View key={k} accessible style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 53, paddingVertical: 8 }, i < rows.length - 1 && s.ruled]}>
          <T soft style={{ flexShrink: 0 }}>{k}</T><T v="strong" style={{ flex: 1, textAlign: 'right' }}>{v}</T>
        </View>
      ))}
    </Card>
  );
}

/** Things that happen one after the other, and how far they have got. */
export function Steps({ steps }: { steps: { title: string; detail?: string; done: boolean }[] }) {
  return (
    <Card style={{ gap: 0 }}>
      {steps.map((x, i) => (
        <View key={x.title} accessible accessibilityLabel={`${x.title}. ${x.detail ?? ''} ${x.done ? 'Done' : 'Not yet'}`} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ alignItems: 'center' }}>
            <Tick on={x.done} />
            {i < steps.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 18, backgroundColor: color.line }} />}
          </View>
          <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? 16 : 0 }}><T v="strong">{x.title}</T>{!!x.detail && <T v="small" soft>{x.detail}</T>}</View>
        </View>
      ))}
    </Card>
  );
}

export function Tick({ on, size = 30 }: { on: boolean; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: on ? color.teal : color.off, backgroundColor: on ? color.teal : color.white, alignItems: 'center', justifyContent: 'center' }}>{on && <Icon name="check" size={size * 0.56} tone={color.white} width={3} />}</View>;
}

/** Pick one of these. The chosen one has a dark edge. */
export function Pick({ on, left, title, detail, right, onPress }: { on: boolean; left?: React.ReactNode; title: string; detail?: string; right?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={[title, detail, right].filter(Boolean).join('. ')} onPress={onPress}
      style={({ pressed }) => [s.card, { backgroundColor: color.white, paddingVertical: 14, borderWidth: 2.5, borderColor: on ? color.teal : color.white }, pressed && s.pressed]}>
      <Item left={left} title={title} detail={detail} right={right ? <T v="strong">{right}</T> : undefined} />
    </Pressable>
  );
}

/** Things to switch on and off, in one card. */
export function Toggles({ items }: { items: { key: string; title: string; detail?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }[] }) {
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      {items.map((x, i) => (
        <View key={x.key} style={[s.listRow, i < items.length - 1 && s.ruled]}>
          <Item title={x.title} detail={x.detail} right={<Switch accessibilityLabel={x.title} value={x.on} disabled={x.disabled} trackColor={{ true: color.teal, false: color.off }} ios_backgroundColor={color.off} thumbColor={color.white} onValueChange={x.onChange} />} />
        </View>
      ))}
    </Card>
  );
}

/** Things to do, in order. */
export function Numbered({ steps }: { steps: string[] }) {
  return (
    <Card>
      {steps.map((x, i) => (
        <View key={x} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: tint.lavender, alignItems: 'center', justifyContent: 'center' }}><T v="label" maxFontSizeMultiplier={1.2}>{i + 1}</T></View>
          <T v="said" style={{ flex: 1, paddingTop: 3 }}>{x}</T>
        </View>
      ))}
    </Card>
  );
}

/** How much of something, as a bar. */
export function Bar({ part, fill = color.teal, back = color.rule }: { part: number; fill?: string; back?: string }) {
  return <View style={{ height: 11, borderRadius: 6, backgroundColor: back, overflow: 'hidden' }}><View style={{ width: `${Math.max(0, Math.min(1, part)) * 100}%`, minWidth: part > 0 ? 11 : 0, height: 11, borderRadius: 6, backgroundColor: fill }} /></View>;
}

/** A tinted card that explains one thing. */
export function Note({ tint: t = 'green', icon = 'phone', art, title, detail, onPress }: { tint?: Tint; icon?: IconName; art?: Art; title: string; detail?: string; onPress?: () => void }) {
  return <Card tint={t} onPress={onPress} label={[title, detail].filter(Boolean).join('. ')}><Item onTint left={<Holder icon={icon} art={art} />} title={title} detail={detail} right={onPress && <Icon name="next" size={20} />} /></Card>;
}

/** Something that has just been done. */
export function Done({ title, detail }: { title: string; detail?: string }) {
  return <View accessibilityLiveRegion="polite"><Note icon="check" title={title} detail={detail} /></View>;
}

/** Two buttons side by side. */
export function Pair({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{React.Children.toArray(children).map((x, i) => <View key={i} style={{ flex: 1 }}>{x}</View>)}</View>;
}

/** A page that slides up for adding or changing one thing. */
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.screen, { paddingTop: 18 }]}>
        <View style={s.header}>
          <T v="title" accessibilityRole="header" style={{ flex: 1 }}>{title}</T>
          <RoundButton icon="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={[s.content, { gap: 18, paddingBottom: 48 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.page },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 6, minHeight: 64, width: '100%', maxWidth: 620, alignSelf: 'center' },
  content: { paddingHorizontal: 18, paddingTop: 8, gap: 14, width: '100%', maxWidth: 620, alignSelf: 'center' },
  card: { borderRadius: 22, padding: 16, gap: 12 },
  list: { paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  listRow: { minHeight: 64, justifyContent: 'center', paddingVertical: 6 },
  ruled: { borderBottomWidth: 1, borderBottomColor: color.rule },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 54, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  buttonSmall: { minHeight: 46, paddingHorizontal: 16 },
  outlined: { borderWidth: 1.5, borderColor: color.line },
  edge: { borderWidth: 1.5, borderColor: color.ink },
  pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
  choice: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: color.line, backgroundColor: color.white, justifyContent: 'center' },
  input: { fontSize: 18, color: color.ink, backgroundColor: color.white, borderWidth: 1.5, borderColor: color.line, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 13, minHeight: 52 },
});
