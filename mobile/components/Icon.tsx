import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { color } from '@/lib/theme';

const paths = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  down: 'M6 9.5l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  play: 'M8 5l11 7-11 7z',
  stop: 'M7 7h10v10H7z',
  send: 'M12 19V5M6 11l6-6 6 6',
  more: 'M5.5 12h.01M12 12h.01M18.500 12h.01',
  phone: 'M6 3.5h3.5l1.5 5-2.3 1.6a12 12 0 0 0 5.200 5.200l1.600-2.300 5 1.500V18a2.500 2.500 0 0 1-2.700 2.500C10.500 20 4 13.500 3.500 6.200A2.500 2.500 0 0 1 6 3.500z',
  scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 12h16',
  book: 'M12 6.500C10 4 5 4 4 5.500V19c2-1.500 6-1.500 8 .5 2-2 6-2 8-.5V5.500C19 4 14 4 12 6.500zM12 6.500V19.500',
  home: 'M4 11l8-7 8 7v9h-5.500v-5.500h-5V20H4z',
  chat: 'M4 5h16v11h-9l-4 4v-4H4z',
  bag: 'M5 8.500h14l-1.200 12H6.200zM8.500 11V7a3.500 3.500 0 0 1 7 0v4',
  family: 'M2 20c0-3.800 2.800-6 6.500-6s6.500 2.200 6.500 6M15.500 4.800a3.500 3.500 0 0 1 0 6.400M18 14.600c2.500.8 4 2.700 4 5.400',
  lock: 'M8 10.500V7.500a4 4 0 0 1 8 0v3',
  mic: 'M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3.500',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 21h4',
  gear: 'M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100',
  globe: 'M3.500 12h17M12 3.500c5 5 5 12 0 17c-5-5-5-12 0-17z',
  clock: 'M12 7v5.500l3.500 2',
  camera: 'M3.500 8h4l1.500-2.500h6L16.500 8h4v11.500h-17z',
  month: 'M3.500 10h17M8 2.800V6.500M16 2.800V6.500',
  minus: 'M5 12h14',
  hear: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11',
};
export type IconName = keyof typeof paths;

export function Icon({ name, size = 22, tone = color.ink, width = 2 }: { name: IconName; size?: number; tone?: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tone} strokeWidth={name === 'more' ? 3.2 : width} strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === 'mic' && <Rect x={9} y={2.5} width={6} height={11.5} rx={3} fill={tone} />}
      {name === 'lock' && <Rect x={5} y={10.5} width={14} height={10} rx={2.5} />}
      {name === 'gear' && <Circle cx={12} cy={12} r={3.2} />}
      {(name === 'globe' || name === 'clock') && <Circle cx={12} cy={12} r={8.5} />}
      {name === 'camera' && <Circle cx={12} cy={13.5} r={3.5} />}
      {name === 'month' && <Rect x={3.5} y={5} width={17} height={15.5} rx={3} />}
      {name === 'family' && <Circle cx={8.5} cy={8} r={3.5} />}
      <Path d={paths[name]} fill={name === 'play' || name === 'stop' ? tone : 'none'} />
    </Svg>
  );
}
