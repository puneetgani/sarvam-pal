import { useRouter } from 'expo-router';
import React, { useState } from 'react';

import { Button, Card, Choices, Holder, Item, Problem, Screen, T, Toggles } from '@/components/ui';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color } from '@/lib/theme';
import type { Settings } from '@/lib/types';

const NIGHT = '22:00-07:00';
const WORK = '09:00-18:00';

export default function Notify() {
  const router = useRouter();
  const settings = useData<Settings>('/settings');
  const { busy, problem, run } = useAction();
  const [change, setChange] = useState<Partial<Pick<Settings, 'tell' | 'quiet' | 'at_work'>>>({});
  const x = settings.data && { ...settings.data, ...change };
  const flip = (k: keyof Settings['tell']) => (on: boolean) => setChange({ ...change, tell: { ...x!.tell, [k]: on } });
  const quiet = x ? [...(x.quiet ? ['night'] : []), ...(x.at_work ? ['work'] : [])] : [];
  const pick = (v: string) => setChange({ ...change, ...(v === 'none' ? { quiet: '', at_work: '' } : v === 'night' ? { quiet: x!.quiet ? '' : NIGHT } : { at_work: x!.at_work ? '' : WORK }) });
  return (
    <Screen title="What Pal tells you" detail="And when it stays quiet" {...settings} onRefresh={settings.refresh}>
      {x && (
        <>
          <Toggles items={[
            { key: 'yes', title: 'Needs a yes from you', detail: 'A number on the bell when something waits', on: x.tell.yes, onChange: flip('yes') },
            { key: 'calls', title: 'After each call home', detail: 'What was said and needed', on: x.tell.calls, onChange: flip('calls') },
            { key: 'medicine', title: 'A missed medicine', detail: 'An hour after it was due', on: x.tell.medicine, onChange: flip('medicine') },
            { key: 'chat', title: 'Family chat', detail: 'Every new message', on: x.tell.chat, onChange: flip('chat') },
          ]} />
          <Choices label="Quiet hours" options={[['night', '10 pm to 7 am'], ['work', 'While I’m at work'], ['none', 'None']]} value={quiet.length ? quiet : ['none']} onChange={pick} />
          <T v="small" soft>{x.at_work ? 'At work means weekdays from 9 am to 6 pm. ' : ''}Things still wait for you under What’s new. Only the number on the bell goes quiet.</T>
          <Card style={{ backgroundColor: color.alarm }}><Item left={<Holder icon="bell" />} title="If someone at home is hurt" detail={x.rings_if_hurt ? 'Pal shows it at once and may ring you, even in quiet hours.' : 'Pal shows it at once in the app, even in quiet hours.'} /></Card>
          <Problem text={problem} />
          <Button title="Save" busy={busy === 'save'} disabled={!Object.keys(change).length} onPress={() => run('save', async () => { await api.patch('/settings', change); router.back(); })} />
          <T v="small" soft center>These show while Pal is open. It can’t send alerts to a locked phone yet.</T>
        </>
      )}
    </Screen>
  );
}
