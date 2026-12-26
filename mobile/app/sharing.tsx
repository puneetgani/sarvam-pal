import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { Face } from '@/components/Picture';
import { Card, Item, Note, OrSay, Problem, s, Screen, T } from '@/components/ui';
import { useAction, useData, useFamily } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Topic } from '@/lib/types';
import { both } from '@/lib/words';

const topics: [Topic, string, string][] = [
  ['calls', 'How I’m doing', 'Pal’s note after each of my calls'],
  ['goals', 'My goals', 'The days I kept them'],
  ['health', 'My health', 'Medicines, visits and reports'],
  ['memories', 'What Pal remembers', 'Never the ones marked private'],
  ['number', 'My phone number', 'So they can ring you from Pal'],
  ['urgent', 'If I’m hurt', 'Pal tells them at once, without asking you again'],
];
type Shares = Record<Topic, string[]>;

export default function Sharing() {
  const router = useRouter();
  const shares = useData<Shares>('/shares');
  const { people } = useFamily();
  const { busy, problem, run } = useAction();
  const others = people.filter((p) => !p.me);

  const flip = (topic: Topic, ids: string[], on: boolean) => run(topic, async () => {
    for (const id of ids) shares.replace(await api.put<Shares>('/shares', { topic, viewer_id: id, on }));
  });

  return (
    <Screen title="What Pal may share" detail="About you, with your family" {...shares} onRefresh={shares.refresh}>
      <Problem text={problem} />
      {shares.data && (
        <Card style={s.list}>
          {topics.map(([topic, title, example], i) => {
            const seeing = others.filter((p) => shares.data![topic].includes(p.id));
            const on = seeing.length > 0;
            return (
              <View key={topic} style={[{ paddingVertical: 14, gap: 12 }, i < topics.length - 1 && s.ruled]}>
                <Item big title={title} detail={example} right={(
                  <Switch accessibilityLabel={title} value={on} disabled={busy === topic || !others.length} trackColor={{ true: color.teal, false: color.off }} ios_backgroundColor={color.off} thumbColor={color.white}
                    onValueChange={(next) => flip(topic, (next ? others : seeing).map((p) => p.id), next)} />
                )} />
                {on && (
                  <View style={[s.wrap, { alignItems: 'center' }]}>
                    {others.map((p) => {
                      const sees = seeing.includes(p);
                      return (
                        <Pressable key={p.id} accessibilityRole="switch" accessibilityState={{ checked: sees }} accessibilityLabel={`${p.name} sees ${title}`} hitSlop={2} disabled={busy === topic}
                          onPress={() => flip(topic, [p.id], !sees)} style={{ width: 62, alignItems: 'center', gap: 2 }}>
                          <View style={{ opacity: sees ? 1 : 0.35 }}><Face name={p.name} picture={p.picture} color={p.color} size={44} /></View>
                          {sees && <View style={{ position: 'absolute', right: 5, top: 26, width: 20, height: 20, borderRadius: 10, backgroundColor: color.teal, borderWidth: 2, borderColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={12} tone={color.white} width={3.5} /></View>}
                          <T v="tiny" soft numberOfLines={1} maxFontSizeMultiplier={1.15}>{p.name}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {on && seeing.length < others.length && <T v="small" soft>Only {both(seeing.map((p) => p.name))} can see this. Tap a face to change that.</T>}
              </View>
            );
          })}
        </Card>
      )}
      <Card tint="lavender">
        <Item onTint left={<View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: color.white, alignItems: 'center', justifyContent: 'center' }}><Icon name="lock" /></View>}
          title="Off means Pal keeps it to itself" detail="For anything not on this list, Pal asks you first. The shopping list, calendar and chat are always for everyone." />
      </Card>
      <Note tint="pink" icon="family" title="Choose person by person" detail="Share your goals with one, not another" onPress={() => router.push('/family/who')} />
      <OrSay>Or say “Pal, don’t tell anyone about this.”</OrSay>
    </Screen>
  );
}
