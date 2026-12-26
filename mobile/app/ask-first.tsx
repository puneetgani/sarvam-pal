import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Button, Choices, Holder, Note, Problem, Rows, Screen, T } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import { tint } from '@/lib/theme';
import type { Settings, Zepto } from '@/lib/types';
import { rupees } from '@/lib/words';

export default function AskFirst() {
  const router = useRouter();
  const settings = useData<Settings>('/settings');
  const zepto = useData<Zepto>('/zepto');
  const { busy, problem, run } = useAction();
  const [limit, setLimit] = useState<string | null>(null);
  const [spend, setSpend] = useState<string | null>(null);
  const x = settings.data;
  const now = limit ?? String(x?.call_limit ?? 0);
  const options: [string, string][] = [['30', '30'], ['60', '60'], ['100', '100'], ['0', 'No limit']];
  if (x?.call_limit && !options.some(([k]) => k === String(x.call_limit))) options.unshift([String(x.call_limit), String(x.call_limit)]);
  const cap = spend ?? String(x?.spend_limit ?? 0);
  const spends: [string, string][] = [['5000', '₹5,000'], ['10000', '₹10,000'], ['20000', '₹20,000'], ['0', 'No limit']];
  if (x?.spend_limit && !spends.some(([k]) => k === String(x.spend_limit))) spends.unshift([String(x.spend_limit), rupees(x.spend_limit)]);
  const ok = <Holder icon="check" fill={tint.green} />;
  return (
    <Screen title="When Pal asks first" detail="Before it spends or shares" {...settings} onRefresh={settings.refresh}>
      {x && (
        <>
          <Rows items={[
            { key: 'spend', title: 'Before it spends', detail: zepto.data?.linked ? 'Phone calls, and orders from your Zepto' : 'Phone calls are the only thing that costs money', left: ok },
            { key: 'add', title: 'Before it adds or sends', detail: 'On a call, it says what it will do and waits', left: ok },
            { key: 'share', title: 'Before it shares', detail: 'Anything new about you', left: ok },
          ]} />
          <Choices label="Most phone calls Pal may make in a month" options={options} value={now} onChange={setLimit} />
          <T v="small" soft>{x.calls_this_month === 1 ? '1 call' : `${x.calls_this_month} calls`} so far this month, for the whole family. {x.auto_calls ? 'Regular calls count too.' : 'Regular calls are switched off on this server.'}</T>
          <Choices label="Warn everyone when spending at home nears" options={spends} value={cap} onChange={setSpend} />
          <T v="small" soft>{rupees(x.spent_this_month)} written down so far this month. It’s a warning only: Pal sees no bank or card.</T>
          <Note tint="lavender" icon="lock" title="Asking can’t be turned off" detail={zepto.data?.linked ? 'Every Zepto order waits for your yes. Pal can’t pay anywhere else.' : 'Pal can’t shop, book or pay at all. That is always you.'} />
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} disabled={Number(now) === x.call_limit && Number(cap) === x.spend_limit} onPress={() => run('save', async () => { await api.patch('/settings', { call_limit: Number(now), spend_limit: Number(cap) }); router.back(); })} />
        </>
      )}
    </Screen>
  );
}
