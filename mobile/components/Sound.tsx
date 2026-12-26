import React from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui';
import { color } from '@/lib/theme';
import { lengthOf } from '@/lib/when';

const BARS = [12, 24, 40, 28, 48, 38, 24, 44, 56, 34, 18, 30, 50, 28, 42, 24, 36, 46, 26, 18, 34, 22, 12];

/** How far through a recording we are. The bars are a drawing, not its real loudness. */
export function SoundLine({ at, length }: { at: number; length: number }) {
  const done = length ? at / length : 0;
  return (
    <View accessible accessibilityLabel={`${lengthOf(at)} of ${lengthOf(length)}`} style={{ gap: 8 }}>
      <View style={{ height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {BARS.map((h, i) => <View key={i} style={{ width: 9, height: h, borderRadius: 4.5, backgroundColor: i / BARS.length < done ? color.coral : '#E0B4BD' }} />)}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T v="small" soft>{lengthOf(at)}</T><T v="small" soft>{length ? lengthOf(length) : ''}</T></View>
    </View>
  );
}
