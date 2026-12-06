import Constants from 'expo-constants';
import { File } from 'expo-file-system';

// In development the API runs on the same machine as the Expo dev server, so reuse its LAN IP.
const devHost = Constants.expoConfig?.hostUri?.split(':')[0];
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost ?? 'localhost'}:3000`;

let token: string | null = null;
export const setToken = (t: string | null) => { token = t; };

export const photoUrl = (photo?: string | null) => (photo ? `${API_URL}/uploads/${photo}` : undefined);
/** An ad's extra file (Ad.media) is a video when its extension says so (server: VIDEO_EXT in common.js). */
export const isVideo = (file: string) => /\.(mp4|mov|m4v|webm|3gp)$/i.test(file);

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
// Field lists and allowed values: docs/team/CONTRACT.md §2.
export type Attrs = {
  species?: string; colors?: string[]; size?: number; fur?: string;
  age?: 'young' | 'adult'; breed?: string; marks?: string[];
};
export type Ad = {
  id: number; user_id: number; category: Category; title: string; description: string; phone: string;
  reward: number | null; lost_at: number | null; lat: number | null; lng: number | null; address: string | null;
  photo: string | null; media?: string[]; attrs: Attrs; status: 'active' | 'closed'; created_at: number;
  district?: string | null; source?: string; source_url?: string | null;
  city?: string | null; // key of CITIES in lib/catalog.ts; null = unknown
};
export type Reason = { ok: boolean; text: string };
export type Signal = {
  key: 'photo' | 'color' | 'size' | 'fur' | 'place' | 'time' | 'breed' | 'age' | 'marks';
  value: number; weight: number; ok: boolean; text: string;
};
export type Match = {
  id: number; ad_id: number; other_id: number; score: number; reasons: Reason[]; status: string; created_at: number;
  other: Ad; signals?: Signal[]; mine?: Ad; side?: 'seeker' | 'finder';
  other_status?: 'new' | 'confirmed' | 'rejected'; // contract v1.2: decision of the other side; status = the viewer's
};
export type User = { id: number; name: string; phone: string; email: string | null; city: string | null; role: 'user' | 'admin' };
export type Notification = { id: number; text: string; ad_id: number | null; match_id: number | null; chat_id: number | null; support_id: number | null; read: number; created_at: number };
