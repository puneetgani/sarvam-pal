import React from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/Icon';
import { color } from '@/lib/theme';

/** Seven days, oldest first. A tick for each one done. */
export function Week({ days, off = color.white, height = 34 }: { days: (boolean | null)[]; off?: string; height?: number }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', gap: 6 }} accessible accessibilityLabel={`Done ${days.filter(Boolean).length} of 7 days`}>
      {days.map((d, i) => <View key={i} style={{ flex: 1, height, borderRadius: height / 2, backgroundColor: d ? color.teal : off, alignItems: 'center', justifyContent: 'center' }}>{d && <Icon name="check" size={height * 0.53} tone={color.white} width={3} />}</View>)}
    </View>
  );
}
