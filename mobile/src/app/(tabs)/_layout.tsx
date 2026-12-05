import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { ColorValue, Pressable } from 'react-native';
import { useAuth } from '@/lib/auth';
import { useNotificationPoll } from '@/lib/notify';
import { C } from '@/lib/ui';

function icon(name: keyof typeof Ionicons.glyphMap) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  };
}

export default function TabLayout() {
  const { user } = useAuth();
  const { unread } = useNotificationPoll(!!user);

  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: C.primary, headerStyle: { backgroundColor: C.bg }, headerTintColor: C.text, sceneStyle: { backgroundColor: C.bg } }}>
      <Tabs.Screen name="index" options={{ title: 'Объявления', tabBarIcon: icon('list') }} />
      <Tabs.Screen name="map" options={{ title: 'Карта', tabBarIcon: icon('map') }} />
      <Tabs.Screen name="mine" options={{
        title: 'Мои', headerTitle: 'Ваши объявления', tabBarIcon: icon('albums'), tabBarBadge: unread || undefined,
        headerRight: () => (
          <Pressable onPress={() => router.push('/notifications')} accessibilityLabel="Уведомления" hitSlop={10} style={{ marginRight: 16 }}>
            <Ionicons name={unread ? 'notifications' : 'notifications-outline'} size={24} color={unread ? C.primary : C.text} />
          </Pressable>
        ),
      }} />
      <Tabs.Screen name="profile" options={{ title: 'Профиль', tabBarIcon: icon('person') }} />
    </Tabs>
  );
}
