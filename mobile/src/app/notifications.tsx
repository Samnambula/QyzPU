import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { api, Notification } from '@/lib/api';
import { ago, C, s } from '@/lib/ui';

export default function Notifications() {
  const [list, setList] = useState<Notification[]>([]);

  useFocusEffect(useCallback(() => {
    api<Notification[]>('/notifications').then((l) => {
      setList(l);
      if (l.some((n) => !n.read)) api('/notifications/read', { body: {} }).catch(() => {});
    }, () => {});
  }, []));

  const open = (n: Notification) => {
    if (n.support_id) router.push('/support');
    else if (n.chat_id) router.push(`/chat/${n.chat_id}`);
    else if (n.match_id) router.push('/matches');
    else if (n.ad_id) router.push(`/ad/${n.ad_id}`);
  };

  return (
    <FlatList
      style={s.screen}
      data={list}
      keyExtractor={(n) => String(n.id)}
      contentContainerStyle={{ padding: 16, gap: 10 }}
      ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', marginTop: 32 }]}>Уведомлений пока нет</Text>}
      renderItem={({ item }) => (
        <Pressable onPress={() => open(item)} style={[s.card, s.row, { gap: 12, borderColor: item.read ? C.line : C.primary }]}>
          <Ionicons name={item.support_id ? 'help-buoy' : item.chat_id ? 'chatbubble' : 'paw'} size={22} color={C.primary} />
          <View style={{ flex: 1 }}>
            <Text style={s.text}>{item.text}</Text>
            <Text style={s.muted}>{ago(item.created_at)}</Text>
          </View>
        </Pressable>
      )}
    />
  );
}
