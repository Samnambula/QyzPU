import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { AdCard, Photo } from '@/components/AdCard';
import { CreateFab } from '@/components/CreateFab';
import { Ad, api, Match } from '@/lib/api';
import { ago, C, s } from '@/lib/ui';

type Chat = { id: number; ad_id: number; ad_title: string; ad_photo: string | null; other_name: string; last_text: string | null; last_at: number | null };
type Tab = 'ads' | 'chats';

// Two halves of the width; the active one shares the panel colour, so it reads as one folder tab with the list below.
function TabButton({ on, label, icon, onPress }: { on: boolean; label: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: on }}
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14,
        backgroundColor: on ? C.card : C.bg, borderTopLeftRadius: 14, borderTopRightRadius: 14,
        borderWidth: 1, borderBottomWidth: on ? 0 : 1, borderColor: on ? C.line : 'transparent', borderBottomColor: C.line }}>
      <Ionicons name={icon} size={18} color={on ? C.primary : C.muted} />
      <Text style={{ fontSize: 15, fontWeight: on ? '700' : '500', color: on ? C.text : C.muted }}>{label}</Text>
    </Pressable>
  );
}

export default function Mine() {
  const [tab, setTab] = useState<Tab>('ads');
  const [ads, setAds] = useState<Ad[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [newMatches, setNewMatches] = useState(0);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([api<Ad[]>('/ads?mine=1').then(setAds), api<Chat[]>('/chats').then(setChats), api<Match[]>('/matches?status=new').then((l) => setNewMatches(l.length))]).catch(() => {}).finally(() => setLoading(false));
  }, []);
  useFocusEffect(load);

  return (
    <View style={s.screen}>
      <Pressable onPress={() => router.push('/matches')} style={[s.card, s.row, { marginHorizontal: 12, marginTop: 12, gap: 10 }]}>
        <Ionicons name="git-compare" size={22} color={C.primary} />
        <Text style={[s.h2, { flex: 1 }]}>Мои совпадения</Text>
        {newMatches > 0 && (
          <View style={{ backgroundColor: C.primary, borderRadius: 11, minWidth: 22, paddingHorizontal: 7, paddingVertical: 2, alignItems: 'center' }}>
            <Text style={{ color: C.primaryText, fontWeight: '700', fontSize: 13 }}>{newMatches}</Text>
          </View>
        )}
        <Ionicons name="chevron-forward" size={18} color={C.muted} />
      </Pressable>
      <View style={{ flexDirection: 'row', paddingHorizontal: 12, paddingTop: 8 }} accessibilityRole="tablist">
        <TabButton on={tab === 'ads'} onPress={() => setTab('ads')} label={`Объявления (${ads.length})`} icon="albums" />
        <TabButton on={tab === 'chats'} onPress={() => setTab('chats')} label={`Чаты (${chats.length})`} icon="chatbubbles" />
      </View>
      <FlatList<Ad | Chat>
        style={{ flex: 1, marginHorizontal: 12, backgroundColor: C.card, borderWidth: 1, borderTopWidth: 0, borderColor: C.line }}
        data={tab === 'ads' ? ads : chats}
        keyExtractor={(i) => `${tab}-${i.id}`}
        refreshing={loading}
        onRefresh={load}
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 96 }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', marginTop: 32, gap: 12 }}>
            <Text style={s.muted}>{tab === 'ads' ? 'У вас пока нет объявлений' : 'Здесь появятся переписки по вашим объявлениям'}</Text>
            {tab === 'ads' && <Pressable style={[s.btn, { paddingHorizontal: 24 }]} onPress={() => router.push('/new')}><Text style={s.btnText}>Создать объявление</Text></Pressable>}
          </View>
        }
        renderItem={({ item }) => tab === 'ads' ? <AdCard ad={item as Ad} /> : <ChatRow chat={item as Chat} />}
      />
      <CreateFab />
    </View>
  );
}

function ChatRow({ chat }: { chat: Chat }) {
  return (
    <Pressable onPress={() => router.push(`/chat/${chat.id}`)} style={[s.card, s.row, { gap: 12 }]}>
      <Photo photo={chat.ad_photo} size={52} />
      <View style={{ flex: 1 }}>
        <Text style={s.h2} numberOfLines={1}>{chat.other_name}</Text>
        <Text style={s.muted} numberOfLines={1}>«{chat.ad_title}»</Text>
        <Text style={s.text} numberOfLines={1}>{chat.last_text ?? 'Нет сообщений'}</Text>
      </View>
      <Text style={s.muted}>{ago(chat.last_at)}</Text>
    </Pressable>
  );
}
