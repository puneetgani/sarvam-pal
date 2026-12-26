import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { useStill } from '@/hooks/useStill';
import { color } from '@/lib/theme';

const HEIGHTS = [14, 26, 40, 22, 48, 34, 54, 30, 44, 20, 36, 24, 12];

/** Bars that follow whoever is talking. The newest sound is in the middle and moves outwards. */
export function VoiceLine({ level }: { level: number }) {
  const latest = useRef(level);
  const still = useStill();
  const [heard, setHeard] = useState<number[]>(() => Array(7).fill(0));

  useEffect(() => { latest.current = level; }, [level]);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setHeard((h) => [Math.min(1, latest.current * 2.4), ...h.slice(0, 6)]), 80);
    return () => clearInterval(timer);
  }, [still]);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 56 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {HEIGHTS.map((h, i) => <View key={i} style={{ width: 5, borderRadius: 3, backgroundColor: color.coral, height: still ? h : 6 + (h - 6) * (0.18 + 0.82 * (heard[Math.abs(i - 6)] ?? 0)) }} />)}
    </View>
  );
}
