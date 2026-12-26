import { File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Share } from 'react-native';

import { Button, Card, Choices, Holder, Pair, Problem, Rows, Screen, T } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useAction, useData } from '@/hooks/useData';
import { api } from '@/lib/api';
import { color, tint } from '@/lib/theme';
import type { Settings } from '@/lib/types';

export default function YourData() {
  const router = useRouter();
  const { signOut } = useAuth();
  const settings = useData<Settings>('/settings');
  const { busy, problem, run } = useAction();
  const [sure, setSure] = useState(false);
  const copy = () => run('copy', async () => {
    const words = JSON.stringify(await api.get('/me/export'), null, 2);
    if (Platform.OS !== 'ios') { await Share.share({ message: words }); return; }
    const file = new File(Paths.cache, 'My Pal data.json');
    file.create({ overwrite: true });
    file.write(words);
    try { await Share.share({ url: file.uri }); } finally { file.delete(); }
  });
  const erase = () => run('erase', async () => { await api.delete('/me'); signOut(); });
  return (
    <Screen title="Your data" detail="It belongs to you" {...settings} onRefresh={settings.refresh}>
      <Rows items={[
        { key: 'memory', title: 'What Pal remembers', detail: 'See, correct or delete it', left: <Holder icon="book" fill={tint.pink} />, onPress: () => router.push('/memory') },
        { key: 'calls', title: 'Call notes', detail: 'What was said and agreed', left: <Holder icon="phone" fill={tint.green} />, onPress: () => router.push('/past-calls') },
        { key: 'health', title: 'Health papers', detail: 'Reports and prescriptions', left: <Holder art="report" fill={tint.blue} />, onPress: () => router.push('/health') },
      ]} />
      {settings.data && <Choices label="Keep the words of your calls" options={[['0', 'Don’t keep'], ['7', '7 days'], ['30', '30 days'], ['-1', 'Always']]} value={String(settings.data.keep_days)} onChange={(v) => run('keep', async () => settings.replace(await api.patch('/settings', { keep_days: Number(v) })))} />}
      <T v="small" soft>Pal never keeps the sound. Notes and memories stay until you delete them.</T>
      <Button look="line" title="Download a copy" busy={busy === 'copy'} onPress={copy} />
      <Problem text={problem} />
      {sure ? (
        <Card style={{ backgroundColor: color.alarm }}>
          <T v="h2">Delete everything?</T>
          <T>Pal forgets you, with your calls, memories, goals and health papers. Your family stays. You can’t undo this.</T>
          <Pair><Button small title="Yes, delete" busy={busy === 'erase'} style={{ backgroundColor: color.coralDeep }} onPress={erase} /><Button small look="white" title="Keep it" onPress={() => setSure(false)} /></Pair>
        </Card>
      ) : <Button look="line" tone={color.coralDeep} title="Delete everything about me" onPress={() => setSure(true)} />}
    </Screen>
  );
}
