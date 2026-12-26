export const color = {
  page: '#F6F7F9',
  blush: '#F3E6E4',
  alarm: '#FAD8D3',
  white: '#FFFFFF',
  ink: '#22212B',
  soft: '#5C5966',
  softOnTint: '#4A4755',
  hint: '#6E6B78',
  coral: '#D95F57',
  coralDeep: '#AE3B37',
  dark: '#2B2A33',
  halo: '#F6CFCB',
  teal: '#2F6F69',
  line: '#CFCDD6',
  rule: '#ECEAF0',
  off: '#85818F',
};

/** One colour per person, used wherever that person appears. */
export const tint = {
  pink: '#FBD3DC',
  green: '#CFE8D0',
  blue: '#C6E0FA',
  yellow: '#F9E89C',
  lavender: '#E6D3FB',
  peach: '#FADDC0',
};
export type Tint = keyof typeof tint;

/** The same colours, deep enough for a small dot or a sound wave. */
export const deep: Record<Tint, string> = {
  pink: '#8E4257', green: '#3F7A4F', blue: '#3472B0', yellow: '#8A6D00', lavender: '#7E52BF', peach: '#A85B1C',
};

/** size, line height, weight */
export const type = {
  hero: [36, 44, 'Bold'],
  big: [27, 35, 'Bold'],
  title: [25, 32, 'Bold'],
  lead: [20, 27, 'SemiBold'],
  h2: [19, 25, 'Bold'],
  strong: [17, 23, 'Bold'],
  said: [17, 23, 'SemiBold'],
  body: [17, 24, 'Medium'],
  label: [16, 21, 'Bold'],
  small: [15, 20, 'Medium'],
  tiny: [14, 18, 'SemiBold'],
} as const;
export type Type = keyof typeof type;

/** Urbanist has no Indian scripts. Kannada and Devanagari get their own face; the rest use the phone's font. */
export function fontFor(text: string, weight: 'Medium' | 'SemiBold' | 'Bold' | 'ExtraBold') {
  if (/[\u0C80-\u0CFF]/.test(text)) return `AnekKannada-${weight === 'ExtraBold' ? 'Bold' : weight}`;
  if (/[\u0900-\u097F]/.test(text)) return `AnekDevanagari-${weight === 'ExtraBold' ? 'Bold' : weight}`;
  return `Urbanist-${weight}`;
}
