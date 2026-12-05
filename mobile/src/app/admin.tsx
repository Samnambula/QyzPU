import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Chips } from '@/components/AttrEditor';
import { Ad, api } from '@/lib/api';
import { ago, C, CATEGORY, s } from '@/lib/ui';

type Tab = 'support' | 'ads' | 'users' | 'stats';
type Ticket = { id: number; topic: string; text: string; status: string; reply: string | null; created_at: number; user_name: string; user_phone: string; ad_id: number | null; ad_title: string | null };
type AdminUser = { id: number; name: string; phone: string; email: string | null; role: string; blocked: boolean; verified: boolean; ads: number; created_at: number };
type AdminAd = Ad & { user_name: string };

const TABS: Record<Tab, string> = { support: 'Обращения', ads: 'Объявления', users: 'Пользователи', stats: 'Статистика' };
const STAT_LABELS: Record<string, string> = {
  users: 'Пользователей', blocked: 'Заблокировано', ads: 'Объявлений', active_ads: 'Активных объявлений',
  matches: 'Совпадений найдено', confirmed: 'Подтверждено владельцами', open_tickets: 'Открытых обращений',
};

function TicketCard({ t, onReplied }: { t: Ticket; onReplied: () => void }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api(`/admin/support/${t.id}/reply`, { body: { reply: draft.trim() } });
      onReplied();
    } catch (e: any) {
      Alert.alert('Ошибка', e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[s.card, { gap: 6 }]}>
      <View style={s.row}>
        <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>№{t.id} · {t.user_name}</Text>
        <Text style={{ color: t.status === 'open' ? C.primary : C.ok, fontWeight: '600' }}>{t.status === 'open' ? 'Открыто' : 'Отвечено'}</Text>
      </View>
      {t.ad_title && <Text style={[s.muted, { textDecorationLine: 'underline' }]} onPress={() => t.ad_id && router.push(`/ad/${t.ad_id}`)}>Объявление: «{t.ad_title}»</Text>}
      <Text style={s.text}>{t.text}</Text>
      <Text style={s.muted}>{t.user_phone} · {ago(t.created_at)}</Text>
      {t.reply ? <Text style={[s.text, { color: C.ok }]}>Ответ: {t.reply}</Text> : (
        <View style={[s.row, { alignItems: 'flex-end' }]}>
          <TextInput style={[s.input, { flex: 1 }]} value={draft} onChangeText={setDraft} placeholder="Ответ пользователю" multiline maxLength={3000} />
          <Pressable onPress={send} disabled={busy || !draft.trim()} accessibilityLabel="Отправить ответ" style={{ padding: 8, opacity: busy || !draft.trim() ? 0.4 : 1 }}>
            {busy ? <ActivityIndicator color={C.primary} /> : <Ionicons name="send" size={22} color={C.primary} />}
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Moderation screen; the server checks role = admin on every request, this screen only hides the entry point. */
export default function Admin() {
  const [tab, setTab] = useState<Tab>('support');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<any[]>([]);
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'stats') setStats(await api('/admin/stats'));
      else setItems(await api(`/admin/${tab}${tab === 'support' ? '' : `?q=${encodeURIComponent(q.trim())}`}`));
    } catch (e: any) {
      Alert.alert('Ошибка', e.message);
    } finally {
      setLoading(false);
    }
  }, [tab, q]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const deleteAd = (a: AdminAd) => Alert.alert('Удалить объявление?', `«${a.title}» от ${a.user_name}. Автор получит уведомление. Это нельзя отменить.`, [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Удалить', style: 'destructive', onPress: async () => { await api(`/admin/ads/${a.id}`, { method: 'DELETE' }).catch((e) => Alert.alert('Ошибка', e.message)); load(); } },
  ]);

  const toggleBlock = (u: AdminUser) => Alert.alert(u.blocked ? 'Разблокировать?' : 'Заблокировать?', `${u.name}, ${u.phone}${u.blocked ? '' : '. Все его сессии будут завершены.'}`, [
    { text: 'Отмена', style: 'cancel' },
    { text: u.blocked ? 'Разблокировать' : 'Заблокировать', style: u.blocked ? 'default' : 'destructive', onPress: async () => {
      await api(`/admin/users/${u.id}/block`, { body: { blocked: !u.blocked } }).catch((e) => Alert.alert('Ошибка', e.message));
      load();
    } },
  ]);

  const renderItem = ({ item }: { item: any }) => {
    if (tab === 'support') return <TicketCard t={item as Ticket} onReplied={load} />;
    if (tab === 'ads') {
      const a = item as AdminAd;
      return (
        <View style={[s.card, s.row, { gap: 10 }]}>
          <Pressable style={{ flex: 1 }} onPress={() => router.push(`/ad/${a.id}`)}>
            <Text style={[s.text, { fontWeight: '700' }]} numberOfLines={1}>{a.title}</Text>
            <Text style={s.muted}>{CATEGORY[a.category].short} · {a.user_name} · {ago(a.created_at)}{a.status === 'closed' ? ' · закрыто' : ''}</Text>
          </Pressable>
          <Pressable onPress={() => deleteAd(a)} hitSlop={8} accessibilityLabel={`Удалить «${a.title}»`}>
            <Ionicons name="trash" size={22} color={C.bad} />
          </Pressable>
        </View>
      );
    }
    const u = item as AdminUser;
    return (
      <View style={[s.card, s.row, { gap: 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={[s.text, { fontWeight: '700' }]}>{u.name}{u.role === 'admin' ? ' · админ' : ''}{u.blocked ? ' · заблокирован' : ''}</Text>
          <Text style={s.muted}>{u.phone}{u.email ? ` · ${u.email}` : ''}</Text>
          <Text style={s.muted}>Объявлений: {u.ads} · {u.verified ? 'подтверждён' : 'не подтверждён'}</Text>
        </View>
        {u.role !== 'admin' && (
          <Pressable onPress={() => toggleBlock(u)} style={[s.btnGhost, { paddingHorizontal: 12, borderColor: u.blocked ? C.ok : C.bad }]}>
            <Text style={{ color: u.blocked ? C.ok : C.bad, fontWeight: '700' }}>{u.blocked ? 'Разблок.' : 'Блок'}</Text>
          </Pressable>
        )}
      </View>
    );
  };

  return (
    <View style={s.screen}>
      <View style={{ padding: 12, gap: 10 }}>
        <Chips options={TABS} value={tab} onChange={(t) => { setTab(t as Tab); setItems([]); }} />
        {(tab === 'ads' || tab === 'users') && (
          <TextInput style={s.input} value={q} onChangeText={setQ} placeholder={tab === 'ads' ? 'Поиск по объявлениям' : 'Имя, телефон или почта'} autoCapitalize="none" />
        )}
      </View>
      {tab === 'stats' ? (
        <View style={{ padding: 12, gap: 8 }}>
          {!stats ? <ActivityIndicator color={C.primary} /> : Object.entries(stats).map(([k, v]) => (
            <View key={k} style={[s.card, s.row, { justifyContent: 'space-between' }]}>
              <Text style={s.text}>{STAT_LABELS[k] ?? k}</Text>
              <Text style={[s.h2, { color: C.primary }]}>{v}</Text>
            </View>
          ))}
        </View>
      ) : (
        <FlatList data={items} keyExtractor={(i) => `${tab}-${i.id}`} renderItem={renderItem} refreshing={loading} onRefresh={load}
          keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, paddingTop: 0, gap: 10, paddingBottom: 48 }}
          ListEmptyComponent={!loading ? <Text style={[s.muted, { textAlign: 'center', marginTop: 24 }]}>Пусто</Text> : undefined} />
      )}
    </View>
  );
}
