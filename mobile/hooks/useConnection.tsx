import { SessionProvider, useSession } from '@livekit/components-react';
import { TokenSource } from 'livekit-client';
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

import { api } from '@/lib/api';

type Call = { call_id: string; url: string; token: string };
type Connection = { denied: boolean; callId: string | null; problem: string | null; connect: () => Promise<void>; disconnect: () => Promise<void> };

const Context = createContext<Connection | null>(null);

export function useConnection() {
  const c = useContext(Context);
  if (!c) throw new Error('useConnection must be used within a ConnectionProvider');
  return c;
}

/** Tell the server too, in case Pal never joined and can't say the call is over. It finds out by itself later if this fails. */
const hangUp = (call: Call) => { api.post(`/calls/${call.call_id}/end`).catch(() => {}); };

/** One conversation with Pal. Our server makes the room and sends the agent to it. */
export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [callId, setCallId] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const call = useRef<Call | null>(null);
  const turn = useRef(0);
  // Not TokenSource.custom: that one keeps a token as each call ends, so the next call would join the old room,
  // even as the person who was signed in before.
  const [source] = useState(() => TokenSource.literal(async () => {
    const c = call.current;
    if (!c) throw new Error('No call has been started');
    return { serverUrl: c.url, participantToken: c.token };
  }));
  const session = useSession(source);
  const { start, end } = session;

  const connect = useCallback(async () => {
    setProblem(null);
    setDenied(false);
    setCallId(null);
    const mine = ++turn.current;
    try {
      const next = await api.post<Call>('/calls/app');
      if (mine !== turn.current) { hangUp(next); return; } // they left before the call began
      call.current = next;
      setCallId(next.call_id);
      await start();
    } catch (e) {
      if (mine !== turn.current) return;
      setDenied((e as Error).name === 'NotAllowedError');
      setProblem((e as Error).message);
    }
  }, [start]);
  const disconnect = useCallback(async () => {
    turn.current++;
    if (call.current) hangUp(call.current);
    await end();
  }, [end]);

  const value = useMemo(() => ({ denied, callId, problem, connect, disconnect }), [denied, callId, problem, connect, disconnect]);
  return <SessionProvider session={session}><Context.Provider value={value}>{children}</Context.Provider></SessionProvider>;
}
