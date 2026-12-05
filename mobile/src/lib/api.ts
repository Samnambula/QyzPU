import Constants from 'expo-constants';
import { File } from 'expo-file-system';

// In development the API runs on the same machine as the Expo dev server, so reuse its LAN IP.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost ?? 'localhost'}:3000`;

let token: string | null = null;
export const setToken = (t: string | null) => { token = t; };

export const photoUrl = (photo?: string | null) => (photo ? `${API_URL}/uploads/${photo}` : undefined);

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    headers: {
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Ошибка ${res.status}`);
  return data;
}

/** Expo's fetch only accepts Blob-like parts, so local files go in as expo-file-system Files. */
export function photoForm(uri: string | null, fields: Record<string, string | number | null | undefined>, field = 'photo') {
  const form = new FormData();
  if (uri) form.append(field, new File(uri) as unknown as Blob);
  for (const [k, v] of Object.entries(fields)) if (v != null) form.append(k, String(v));
  return form;
}

export type Category = 'lost' | 'found' | 'adopt_wish' | 'rehome';
export type Attrs = { species?: string; colors?: string[]; size?: number; fur?: string };
export type Ad = {
  id: number; user_id: number; category: Category; title: string; description: string; phone: string;
  reward: number | null; lost_at: number | null; lat: number | null; lng: number | null; address: string | null;
  photo: string | null; attrs: Attrs; status: 'active' | 'closed'; created_at: number;
};
export type Reason = { ok: boolean; text: string };
export type Match = { id: number; score: number; reasons: Reason[]; status: string; other: Ad };
export type User = { id: number; name: string; phone: string; email: string | null; city: string | null; role: 'user' | 'admin' };
export type Notification = { id: number; text: string; ad_id: number | null; match_id: number | null; chat_id: number | null; support_id: number | null; read: number; created_at: number };
