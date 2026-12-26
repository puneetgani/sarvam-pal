import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Choices, Problem, Screen, T, Toggles } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData } from '@/hooks/useData';
import { LookPreview, sizes, useLook } from '@/hooks/useLook';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Settings } from '@/lib/types';

/** Voice and captions follow the person. Text size and colours stay on this phone. */
export default function Easier() {
  const router = useRouter();
  const look = useLook();
  const { refresh } = useAuth();
  const settings = useData<Settings>('/settings');
  const { busy, problem, run } = useAction();
  const [mine, setMine] = useState({ size: look.size, strong: look.strong });
  const [change, setChange] = useState<Partial<Pick<Settings, 'voice' | 'pace' | 'captions'>>>({});
  const x = settings.data && { ...settings.data, ...change };
  const at = Math.max(0, sizes.indexOf(mine.size as (typeof sizes)[number]));
  const step = (i: number) => setMine({ ...mine, size: sizes[Math.max(0, Math.min(sizes.length - 1, i))] });
  const save = () => run('save', async () => { if (Object.keys(change).length) { await api.patch('/settings', change); await refresh(); } look.change(mine); router.back(); });
  return (
    <Screen title="Easier to hear and read" detail="Changes every screen" {...settings} onRefresh={settings.refresh}>
      {x && (
        <>
          <Card>
            <T v="label">Text size</T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessible accessibilityRole="adjustable" accessibilityLabel="Text size" accessibilityValue={{ text: `${at + 1} of ${sizes.length}` }}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => step(at + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
              <T v="label" allowFontScaling={false}>A</T>
              <View style={{ flex: 1, height: 44, flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ position: 'absolute', left: 0, right: 0, height: 8, borderRadius: 4, backgroundColor: color.rule }}><View style={{ width: `${(at / (sizes.length - 1)) * 100}%`, height: 8, borderRadius: 4, backgroundColor: color.teal }} /></View>
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
                  {sizes.map((z, i) => <Pressable key={z} hitSlop={{ left: 12, right: 12 }} onPress={() => step(i)} style={{ width: 28, height: 44, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: i === at ? 26 : 10, height: i === at ? 26 : 10, borderRadius: 13, backgroundColor: i <= at ? color.teal : color.line }} /></Pressable>)}
                </View>
              </View>
              <T v="big" allowFontScaling={false}>A</T>
            </View>
            <LookPreview look={mine}><View style={{ backgroundColor: color.blush, borderRadius: 14, padding: 14, borderWidth: mine.strong ? 1.5 : 0 }}><T v="said">Pal spoke to Mummie at 6 pm.</T><T v="small" soft>Rice is needed at home.</T></View></LookPreview>
          </Card>
          <Choices label="Pal’s voice" options={[['woman', 'Woman'], ['man', 'Man']]} value={x.voice || 'woman'} onChange={(voice) => setChange({ ...change, voice })} />
          <Choices label="How fast?" options={[['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]} value={x.pace || 'normal'} onChange={(pace) => setChange({ ...change, pace })} />
          <Toggles items={[
            { key: 'strong', title: 'Stronger colours', detail: 'Darker text, clearer edges', on: mine.strong, onChange: (strong) => setMine({ ...mine, strong }) },
            { key: 'captions', title: 'Show words while Pal speaks', detail: 'So you can read along', on: x.captions, onChange: (captions) => setChange({ ...change, captions }) },
          ]} />
          <T v="small" soft>The voice changes on your next talk with Pal. Phone calls to keypad phones keep their own voice.</T>
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} onPress={save} />
        </>
      )}
    </Screen>
  );
}
