import React from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { T } from '@/components/ui';
import { art, type Art } from '@/lib/art';
import { color, tint, type Tint } from '@/lib/theme';

export function Picture({ name, width, height = width, label }: { name: Art; width: number; height?: number; label?: string }) {
  return (
    <View accessible={!!label} accessibilityRole={label ? 'image' : undefined} accessibilityLabel={label} accessibilityElementsHidden={!label} importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}>
      <SvgXml xml={art[name]} width={width} height={height} />
    </View>
  );
}

/** A picture in a round holder. */
export function Badge({ name, size = 52, fill = color.white }: { name: Art; size?: number; fill?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
      <Picture name={name} width={Math.round(size * 0.74)} />
    </View>
  );
}

const faces: [RegExp, Art][] = [
  [/^(mummie|mummy|mum|mom|amma|maa?|aai)$/i, 'mummie'], [/^(papa|pappa|appa|dad|daddy|baba|nanna)$/i, 'papa'],
  [/^(chachu|chacha|kaka|uncle|tau|mamaji)$/i, 'chachu'], [/^rahul$/i, 'rahul'], [/^anu$/i, 'anu'],
];

export const drawnFaces = ['mummie', 'papa', 'rahul', 'anu', 'chachu'] as const;

/** The face they chose, the drawn face for a name we have one for, or their first letter on their own colour. */
export function Face({ name, picture, color: c = 'blue', size = 52, ring = 0 }: { name: string; picture?: string; color?: Tint; size?: number; ring?: number }) {
  const drawn = drawnFaces.find((f) => f === picture) ?? faces.find(([names]) => names.test(name.trim()))?.[1];
  const inner = size - ring * 2;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: ring, borderColor: color.white, backgroundColor: tint[c], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {drawn ? <SvgXml xml={art[drawn]} width={inner} height={inner} /> : <T style={{ fontSize: size * 0.42, lineHeight: size * 0.56 }} allowFontScaling={false}>{[...name.trim()][0]?.toUpperCase()}</T>}
    </View>
  );
}

/** The picture that fits something the family needs. */
export function pictureFor(item: string): Art {
  const words: [RegExp, Art][] = [
    [/\b(tablets?|medicines?|pills?|capsules?|syrup|strips?|insulin|drops)\b|\d\s*mg\b/i, 'pills'], [/\b(ride|cab|auto|taxi|car|lift)\b/i, 'car'],
    [/\b(diyas?|lamps?|candles?|agarbatti)\b/i, 'diya'], [/\b(laddu|laddoo|sweets?|mithai|holige)\b/i, 'laddu'], [/\b(dal|daal|lentils?|chana|rajma|moong|urad|besan)\b/i, 'dal'], [/\b(coffee|chicory)\b/i, 'coffee'], [/\b(tea|chai)\b/i, 'tea'], [/\b(oil|ghee)\b/i, 'oil'], [/\b(soap|shampoo|detergent)\b/i, 'soap'],
    [/\b(spectacles|glasses|specs)\b/i, 'spectacles'], [/\b(rice|atta|flour|sugar|wheat|rava|poha)\b/i, 'rice'],
  ];
  return words.find(([w]) => w.test(item))?.[1] ?? 'groceries';
}
