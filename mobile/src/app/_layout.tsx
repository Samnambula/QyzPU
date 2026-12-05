import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AuthProvider, useAuth } from '@/lib/auth';
import { onNotificationTap } from '@/lib/notify';
import { C } from '@/lib/ui';

SplashScreen.preventAutoHideAsync();

function Root() {
  const { user, ready, consented } = useAuth();

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  // Tapping a system notification opens the related chat or ad.
  useEffect(() => onNotificationTap((d) => {
    if (d.support_id) router.push('/support');
    else if (d.chat_id) router.push(`/chat/${d.chat_id}`);
    else if (d.ad_id) router.push(`/ad/${d.ad_id}`);
  }), []);

  if (!ready) return null;
  // Where the user belongs right now. Every guard redirects here when it closes: the root stack has no anchor,
  // so without redirectTo the welcome/login screen would just stay open after consent or sign-in.
  const home = user ? '/' : consented ? '/login' : '/welcome';
  return (
    <Stack screenOptions={{ headerTintColor: C.text, headerStyle: { backgroundColor: C.bg }, contentStyle: { backgroundColor: C.bg }, headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Protected guard={!!user} redirectTo={home}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="ad/[id]" options={{ title: 'Объявление' }} />
        <Stack.Screen name="new" options={{ title: 'Новое объявление', presentation: 'modal' }} />
        <Stack.Screen name="smart-search" options={{ title: 'Умный поиск' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Чат' }} />
        <Stack.Screen name="notifications" options={{ title: 'Уведомления' }} />
        <Stack.Screen name="support" options={{ title: 'Техническая поддержка' }} />
        <Stack.Screen name="admin" options={{ title: 'Админ-панель' }} />
        <Stack.Screen name="matches" options={{ title: 'Совпадения' }} />
        <Stack.Screen name="import" options={{ title: 'Добавить с другой площадки' }} />
      </Stack.Protected>
      {/* First launch: safety notice + privacy/cookie consent, then SMS login. */}
      <Stack.Protected guard={!user && !consented} redirectTo={home}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!user && consented} redirectTo={home}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Screen name="privacy" options={{ title: 'Политика конфиденциальности' }} />
    </Stack>
  );
}

export default function Layout() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
