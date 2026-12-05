import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Chips } from '@/components/AttrEditor';
import { api } from '@/lib/api';
import { ago, C, s } from '@/lib/ui';

type Ticket = { id: number; topic: string; text: string; status: 'open' | 'answered'; reply: string | null; created_at: number; ad_id: number | null };

// Keys must match SUPPORT_TOPICS in server/src/index.js.
const TOPICS: Record<string, string> = { app: 'Ошибка в приложении', ad: 'Проблема с объявлением', fraud: 'Мошенничество', account: 'Аккаунт и вход', other: 'Другое' };

/** Technical support: write a request (optionally about an ad) and read the answers. */
export default function Support() {
  const { ad_id } = useLocalSearchParams<{ ad_id?: string }>();
  const [topic, setTopic] = useState(ad_id ? 'ad' : 'app');
  const [text, setText] = useState('');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { api<Ticket[]>('/support').then(setTickets, () => {}); }, []);
  useFocusEffect(load);

  const send = async () => {
    if (!text.trim()) return Alert.alert('Опишите проблему');
    setBusy(true);
    try {
      await api('/support', { body: { topic, text: text.trim(), ad_id: ad_id ? Number(ad_id) : null } });
      setText('');
      load();
      Alert.alert('Обращение отправлено', 'Ответ придёт в уведомления и появится на этом экране.');
    } catch (e: any) {
      Alert.alert('Не отправлено', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <View style={[s.card, s.row, { gap: 12 }]}>
          <Ionicons name="help-buoy" size={28} color={C.primary} />
          <Text style={[s.text, { flex: 1 }]}>Опишите проблему — ответим в течение рабочего дня. Не присылайте коды из SMS, пароли и данные карт.</Text>
        </View>
        {ad_id && <Text style={s.muted}>Обращение по объявлению №{ad_id}</Text>}

        <Text style={s.label}>Тема</Text>
        <Chips options={TOPICS} value={topic} onChange={setTopic} />
        <Text style={s.label}>Сообщение</Text>
        <TextInput style={[s.input, { minHeight: 110, textAlignVertical: 'top' }]} value={text} onChangeText={setText} multiline maxLength={3000}
          placeholder={topic === 'fraud' ? 'Что произошло? Просили ли предоплату, коды, данные карты?' : 'Что случилось и на каком экране?'} />
        <Pressable style={[s.btn, { opacity: busy ? 0.6 : 1 }]} onPress={send} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <><Ionicons name="send" size={18} color="#fff" /><Text style={s.btnText}>Отправить в поддержку</Text></>}
        </Pressable>

        {tickets.length > 0 && <Text style={[s.h2, { marginTop: 12 }]}>Мои обращения</Text>}
        {tickets.map((t) => (
          <View key={t.id} style={[s.card, { gap: 6 }]}>
            <View style={s.row}>
              <Text style={[s.text, { fontWeight: '700', flex: 1 }]}>№{t.id} · {TOPICS[t.topic] ?? t.topic}</Text>
              <Text style={{ color: t.status === 'answered' ? C.ok : C.muted, fontWeight: '600' }}>{t.status === 'answered' ? 'Есть ответ' : 'В работе'}</Text>
            </View>
            <Text style={s.text}>{t.text}</Text>
            <Text style={s.muted}>{ago(t.created_at)}</Text>
            {t.reply && (
              <View style={{ backgroundColor: C.bg, borderRadius: 10, padding: 10, gap: 4 }}>
                <Text style={[s.muted, { fontWeight: '700' }]}>Ответ поддержки</Text>
                <Text style={s.text}>{t.reply}</Text>
              </View>
            )}
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
