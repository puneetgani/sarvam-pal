import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { api } from '@/lib/api';
import type { Family } from '@/lib/types';

/** Load a path whenever the screen comes into view. `every` also polls while it stays there. */
export function useData<T>(path: string | null, every?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!path) return;
    const turn = ++latest.current;
    try {
      const fresh = await api.get<T>(path);
      if (turn !== latest.current) return; // a newer answer is already on screen
      setData(fresh);
      setError(null);
    } catch (e) {
      if (turn === latest.current) setError((e as Error).message);
    }
  }, [path]);

  useFocusEffect(useCallback(() => {
    load();
    if (!every) return;
    const timer = setInterval(load, every);
    return () => clearInterval(timer);
  }, [load, every]));

  const replace = useCallback((fresh: T) => { latest.current++; setData(fresh); }, []);
  const refresh = useCallback(async () => { setRefreshing(true); await load(); setRefreshing(false); }, [load]);
  // Keep showing what we have if a later refresh fails.
  return { data, error: data ? null : error, loading: !data && !error, refreshing, refresh, replace, load };
}

/** Run a change, keeping track of progress and what went wrong. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const run = useCallback(async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setProblem(null);
    try { await fn(); } catch (e) { setProblem((e as Error).message); } finally { setBusy(null); }
  }, []);
  return { busy, problem, run, clear: useCallback(() => setProblem(null), []) };
}

export function useFamily() {
  const state = useData<Family>('/family');
  const people = state.data?.people ?? [];
  return { ...state, people, me: people.find((p) => p.me), find: (id: string | null | undefined) => people.find((p) => p.id === id) };
}
