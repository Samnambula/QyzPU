import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { api, Notification } from './api';

type NotificationsModule = typeof import('expo-notifications');
type TapData = { ad_id?: number; chat_id?: number; support_id?: number };

// expo-notifications loads native modules (ExpoApplication, …) when imported; a runtime without them
// (some Expo Go versions, an older dev build) throws right at import and would take the whole app down.
// Load it defensively: without it we keep the in-app notification list and badge, just no system banners.
let N: NotificationsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  N = require('expo-notifications') as NotificationsModule;
  N.setNotificationHandler({
    handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }),
  });
} catch (e) {
  N = null;
  console.warn('System notifications unavailable in this build:', (e as Error).message);
}

export async function askNotificationPermission() {
  if (!N) return;
  // Android 13+ shows the permission prompt only after a channel exists.
  if (Platform.OS === 'android') await N.setNotificationChannelAsync('default', { name: 'Совпадения и сообщения', importance: N.AndroidImportance.HIGH });
  await N.requestPermissionsAsync();
}

/** Calls back with the notification's data when the user taps a system notification. Returns unsubscribe. */
export function onNotificationTap(cb: (d: TapData) => void) {
  if (!N) return () => {};
  const sub = N.addNotificationResponseReceivedListener((r) => cb(r.notification.request.content.data as TapData));
  return () => sub.remove();
}

// shortcut: polls the API and shows local notifications while the app runs (Expo Go has no remote push
// on Android). Switch to expo-notifications push tokens in a development build for background delivery.
export function useNotificationPoll(enabled: boolean, intervalMs = 15000) {
  const [unread, setUnread] = useState(0);
  const lastId = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const tick = async () => {
      const list = await api<Notification[]>('/notifications').catch(() => null);
      if (!alive || !list) return;
      setUnread(list.filter((n) => !n.read).length);
      // First load only remembers where we are, so old notifications don't pop up again.
      if (N && lastId.current != null) {
        for (const n of list.filter((n) => n.id > lastId.current! && !n.read).reverse()) {
          N.scheduleNotificationAsync({ content: { title: 'Лапка', body: n.text, data: { ad_id: n.ad_id, chat_id: n.chat_id, support_id: n.support_id } }, trigger: null })
            .catch(() => {});
        }
      }
      lastId.current = Math.max(lastId.current ?? 0, ...list.map((n) => n.id));
    };
    tick();
    const t = setInterval(tick, intervalMs);
    return () => { alive = false; clearInterval(t); };
  }, [enabled, intervalMs]);

  return { unread, refresh: () => setUnread(0) };
}
