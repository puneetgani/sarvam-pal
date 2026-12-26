import * as SecureStore from 'expo-secure-store';

import type { EmergencyCard } from './types';

/** Emergency cards kept in this phone's locked storage, so they open without internet. */
const key = (person: string) => `pal-card-${person}`;
const ALL = 'pal-cards';
const saved = async (): Promise<string[]> => { try { return JSON.parse((await SecureStore.getItemAsync(ALL)) ?? '[]'); } catch { return []; } };

export async function keepCard(c: EmergencyCard) {
  await SecureStore.setItemAsync(key(c.person_id), JSON.stringify(c));
  await SecureStore.setItemAsync(ALL, JSON.stringify([...new Set([...(await saved()), c.person_id])]));
}
export async function keptCard(person: string): Promise<EmergencyCard | null> {
  try { return JSON.parse((await SecureStore.getItemAsync(key(person))) ?? 'null'); } catch { return null; }
}
export const dropCard = (person: string) => SecureStore.deleteItemAsync(key(person));
/** The next person on this phone must not see them. */
export async function forgetCards() {
  for (const p of await saved()) await dropCard(p);
  await SecureStore.deleteItemAsync(ALL);
}
