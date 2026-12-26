import * as SecureStore from 'expo-secure-store';
import type { Href } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { api, setToken, whenSignedOut } from '@/lib/api';
import { forgetCards } from '@/lib/card';
import { forgetWaiting } from '@/lib/later';
import type { Mine } from '@/lib/types';

type Me = Mine;
type Auth = { ready: boolean; signedIn: boolean; me: Me | null; signIn: (token: string, next?: Href) => Promise<void>; takeNext: () => Href | null; signOut: () => void; refresh: () => Promise<void> };

const Context = createContext<Auth | null>(null);
const KEY = 'pal-token';

export function useAuth() {
  const auth = useContext(Context);
  if (!auth) throw new Error('useAuth must be used within an AuthProvider');
  return auth;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [me, setMe] = useState<Me | null>(null);

  const refresh = useCallback(async () => setMe(await api.get<Me>('/me')), []);
  const signOut = useCallback(() => {
    setToken(null);
    setMe(null);
    setSignedIn(false);
    SecureStore.deleteItemAsync(KEY);
    forgetCards().catch(() => {});
    forgetWaiting(); // the next person on this phone must not send them
  }, []);
  const next = useRef<Href | null>(null); // the page to open once Home is up
  const takeNext = useCallback(() => { const n = next.current; next.current = null; return n; }, []);
  const signIn = useCallback(async (token: string, then?: Href) => {
    next.current = then ?? null;
    await SecureStore.setItemAsync(KEY, token);
    setToken(token);
    await refresh();
    setSignedIn(true);
  }, [refresh]);

  useEffect(() => {
    whenSignedOut(signOut);
    (async () => {
      const saved = await SecureStore.getItemAsync(KEY).catch(() => null);
      if (saved) {
        setToken(saved);
        setSignedIn(true);
        await refresh().catch(() => {}); // offline: stay signed in and let each screen offer to retry
      }
      setReady(true);
    })();
  }, [refresh, signOut]);

  const value = useMemo(() => ({ ready, signedIn, me, signIn, takeNext, signOut, refresh }), [ready, signedIn, me, signIn, takeNext, signOut, refresh]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
