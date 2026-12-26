import * as SecureStore from 'expo-secure-store';

import { api, fileForm, Refused } from '@/lib/api';

/** Voice messages recorded without internet, waiting on this phone. */
const KEY = 'pal-later';
let sending = false;

async function waiting(): Promise<string[]> {
  try { return JSON.parse((await SecureStore.getItemAsync(KEY)) ?? '[]'); } catch { return []; }
}
const keep = (uris: string[]) => (uris.length ? SecureStore.setItemAsync(KEY, JSON.stringify(uris)) : SecureStore.deleteItemAsync(KEY));

export async function sendLater(uri: string) { await keep([...(await waiting()), uri]); }
export const forgetWaiting = () => SecureStore.deleteItemAsync(KEY);

/** Send what is waiting. Returns how many went, and what Pal couldn't use. */
export async function sendWaiting(): Promise<{ sent: number; lost: number }> {
  if (sending) return { sent: 0, lost: 0 };
  sending = true;
  let sent = 0;
  let lost = 0;
  try {
    for (const uri of await waiting()) {
      try {
        await api.post('/chat/voice', fileForm(uri, 'message.m4a', 'audio/mp4'));
        sent++;
      } catch (e) {
        // No words in it, or too long: trying again won't help. For anything else, keep it and the rest for next time.
        if (!(e instanceof Refused) || ![413, 415, 422].includes(e.status)) break;
        lost++;
      }
      await keep((await waiting()).filter((u) => u !== uri));
    }
  } finally { sending = false; }
  return { sent, lost };
}
