import DateTimePicker from '@react-native-community/datetimepicker';
import React, { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, T } from '@/components/ui';
import { color } from '@/lib/theme';
import { clock, shortDay } from '@/lib/when';

/** Pick a day, and a time unless `dayOnly`. */
export function When({ label, value, onChange, dayOnly, from }: { label: string; value: Date; onChange: (d: Date) => void; dayOnly?: boolean; from?: Date }) {
  const [picking, setPicking] = useState<'date' | 'time' | null>(null);
  return (
    <View style={{ gap: 8 }}>
      <T v="label">{label}</T>
      {Platform.OS === 'ios' ? (
        <View style={{ alignItems: 'flex-start' }}><DateTimePicker value={value} minimumDate={from} mode={dayOnly ? 'date' : 'datetime'} minuteInterval={5} accentColor={color.teal} onChange={(_, d) => d && onChange(d)} /></View>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button look="line" style={{ flex: 1 }} title={shortDay(value.toISOString())} onPress={() => setPicking('date')} />
          {!dayOnly && <Button look="line" style={{ flex: 1 }} title={clock(value.toISOString())} onPress={() => setPicking('time')} />}
          {picking && <DateTimePicker value={value} minimumDate={from} mode={picking} onChange={(ev, d) => { setPicking(null); if (ev.type === 'set' && d) onChange(d); }} />}
        </View>
      )}
    </View>
  );
}
