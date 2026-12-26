import * as SecureStore from 'expo-secure-store';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/** How this phone shows Pal: how big the words are, and whether colours are stronger. Kept on the phone, not in the account. */
type Look = { size: number; strong: boolean };
const PLAIN: Look = { size: 1, strong: false };
const KEY = 'pal-look';
export const sizes = [0.9, 1, 1.12, 1.25, 1.4] as const;

const Context = createContext<Look & { change: (look: Look) => void }>({ ...PLAIN, change: () => {} });
export const useLook = () => useContext(Context);

export function LookProvider({ children }: { children: React.ReactNode }) {
  const [look, setLook] = useState(PLAIN);
  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((saved) => {
      const x = JSON.parse(saved ?? 'null');
      if (x && sizes.includes(x.size)) setLook({ size: x.size, strong: !!x.strong });
    }).catch(() => {});
  }, []);
  const change = useCallback((next: Look) => { setLook(next); SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {}); }, []);
  const value = useMemo(() => ({ ...look, change }), [look, change]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Shows what a size looks like before it is saved. */
export function LookPreview({ look, children }: { look: Look; children: React.ReactNode }) {
  const value = useMemo(() => ({ ...look, change: () => {} }), [look]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
