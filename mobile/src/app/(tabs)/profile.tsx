import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { CityPicker } from '@/components/CityPicker';
import { api, User } from '@/lib/api';
import { CITIES, cityKey } from '@/lib/catalog';
import { useAuth } from '@/lib/auth';
import { C, s } from '@/lib/ui';

export default function Profile() {
  const { user, setUser, signOut } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  // Old profiles may hold free text: show it as the listed city when the name matches.
  const [city, setCity] = useState<string | null>(CITIES[cityKey(user?.city) ?? ''] ?? user?.city ?? null);
  const [stats, setStats] = useState<{ total: number; active: number } | null>(null);

  useFocusEffect(useCallback(() => { api<{ stats: { total: number; active: number } }>('/me').then((m) => setStats(m.stats), () => {}); }, []));

  const save = async () => {
    try {
      setUser({ ...(await api<User>('/me', { method: 'PATCH', body: { name, city } })) });
      Alert.alert('Сохранено');
    } catch (e: any) {
      Alert.alert('Ошибка', e.message);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={[s.card, s.row, { gap: 14 }]}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 24, fontWeight: '800' }}>{user?.name[0]?.toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.h2}>{user?.name}</Text>
          <Text style={s.muted}>{user?.phone}{user?.email ? ` · ${user.email}` : ''}</Text>
          {stats && <Text style={s.muted}>Объявлений: {stats.total ?? 0}, активных: {stats.active ?? 0}</Text>}
        </View>
      </View>

      <View style={s.card}>
        <Text style={[s.label, { marginTop: 0 }]}>Имя</Text>
        <TextInput style={s.input} value={name} onChangeText={setName} />
        <Text style={s.label}>Город</Text>
        <CityPicker byName value={city} empty="Не указан" onChange={setCity} />
        <Pressable style={[s.btn, { marginTop: 14 }]} onPress={save}><Text style={s.btnText}>Сохранить</Text></Pressable>
      </View>

      <Pressable style={s.btnGhost} onPress={() => router.push('/notifications')}>
        <Ionicons name="notifications" size={18} color={C.text} /><Text style={s.btnGhostText}>Уведомления</Text>
      </Pressable>
      {user?.role === 'admin' && (
        <Pressable style={[s.btn]} onPress={() => router.push('/admin')}>
          <Ionicons name="shield" size={18} color="#fff" /><Text style={s.btnText}>Админ-панель</Text>
        </Pressable>
      )}
      <Pressable style={s.btnGhost} onPress={() => router.push('/support')}>
        <Ionicons name="help-buoy" size={18} color={C.text} /><Text style={s.btnGhostText}>Техническая поддержка</Text>
      </Pressable>
      <Pressable style={s.btnGhost} onPress={() => router.push('/privacy')}>
        <Ionicons name="shield-checkmark" size={18} color={C.text} /><Text style={s.btnGhostText}>Политика конфиденциальности</Text>
      </Pressable>
      <Pressable style={s.btnGhost} onPress={signOut}>
        <Ionicons name="log-out" size={18} color={C.bad} /><Text style={[s.btnGhostText, { color: C.bad }]}>Выйти</Text>
      </Pressable>
    </ScrollView>
  );
}
