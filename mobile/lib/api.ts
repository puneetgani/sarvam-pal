import Constants from 'expo-constants';

/** In development the server runs on the same computer as Expo. */
const host = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
export const API = process.env.EXPO_PUBLIC_API_URL ?? `http://${host}:8000`;

export const OFFLINE = 'You’re not connected.';

/** What the server said was wrong. */
export class Refused extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

let token: string | null = null;
let onSignedOut = () => {};

export const setToken = (t: string | null) => { token = t; };
export const whenSignedOut = (fn: () => void) => { onSignedOut = fn; };
export const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(API + path, {
      method,
      headers: { ...authHeaders(), ...(body && !form ? { 'Content-Type': 'application/json' } : {}) },
      body: form ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(OFFLINE);
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  if (res.status === 401 && token) onSignedOut();
  throw new Refused(typeof data?.detail === 'string' ? data.detail : res.status >= 500 ? 'Something went wrong in Pal. Try again in a minute.' : 'Some details are missing or not filled in correctly.', res.status);
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

/** React Native uploads a file from its path. */
export function fileForm(uri: string, name: string, mime: string, extra: Record<string, string> = {}) {
  const form = new FormData();
  form.append('file', { uri, name, type: mime } as unknown as Blob);
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return form;
}
