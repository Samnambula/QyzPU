import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Keyboard, KeyboardAvoidingView, Linking, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaViewer } from '@/components/MediaStrip';
import { api, photoForm, photoUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { C, s } from '@/lib/ui';

type Message = { id: number; user_id: number; text: string; created_at: number; file: string | null; file_name: string | null; file_type: string | null };

const EMOJI = '😀 😂 😊 😍 🥰 😘 😉 😎 🤔 😢 😭 😡 😱 🙏 👍 👎 👏 🙌 💪 🤝 ❤️ 💔 🔥 ✨ 🎉 ✅ ❌ ❗ ❓ 📍 📞 📷 🐶 🐱 🐾 🐕 🐈 🐦 🐰 🏠 🦴 🥺 😅 🤗 👋'.split(' ');

/** Copy a picked file under its real name so the other person sees "справка.pdf", not a cache id. */
async function named(uri: string, name: string) {
  const dir = new Directory(Paths.cache, `upload-${Date.now()}`);
  dir.create();
  const dest = new File(dir, name.replace(/[\\/]/g, '_'));
  await new File(uri).copy(dest);
  return dest.uri;
}

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);

  // shortcut: polls every 3 s; switch to WebSocket if chats get busy.
  useEffect(() => {
    let alive = true;
    const tick = () => api<Message[]>(`/chats/${id}/messages?after=${lastId.current}`).then((m) => {
      if (!alive || !m.length) return;
      lastId.current = m[m.length - 1].id;
      setMessages((prev) => [...prev, ...m.filter((x) => !prev.some((p) => p.id === x.id))]);
    }, () => {});
    tick();
    const t = setInterval(tick, 3000);
    return () => { alive = false; clearInterval(t); };
  }, [id]);

  const add = (m: Message) => setMessages((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m]));

  const send = async (file?: { uri: string; name: string }) => {
    const body = text.trim();
    if (!body && !file) return;
    setSending(true);
    try {
      const form = file ? photoForm(await named(file.uri, file.name), { text: body }, 'file') : undefined;
      add(await api<Message>(`/chats/${id}/messages`, form ? { form } : { body: { text: body } }));
      setText('');
    } catch (e: any) {
      Alert.alert('Не отправлено', e.message);
    } finally {
      setSending(false);
    }
  };

  const attach = () => Alert.alert('Прикрепить', undefined, [
    {
      text: 'Фото', onPress: async () => {
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
        if (!r.canceled) send({ uri: r.assets[0].uri, name: r.assets[0].fileName ?? 'photo.jpg' });
      },
    },
    {
      text: 'Файл', onPress: async () => {
        const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
        if (!r.canceled) send({ uri: r.assets[0].uri, name: r.assets[0].name });
      },
    },
    { text: 'Отмена', style: 'cancel' },
  ]);

  return (
    <KeyboardAvoidingView style={s.screen} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <View style={[s.row, { backgroundColor: '#FFF4E6', paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderColor: C.line }]}>
        <Ionicons name="shield-checkmark" size={16} color={C.primary} />
        <Text style={[s.muted, { flex: 1, fontSize: 12 }]}>Не сообщайте коды из SMS, данные карт и пароли. Не переводите предоплату незнакомцам.</Text>
      </View>
      {messages.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={s.muted}>Напишите первое сообщение</Text>
        </View>
      ) : (
        <FlatList
          data={[...messages].reverse()}
          inverted
          keyExtractor={(m) => String(m.id)}
          contentContainerStyle={{ padding: 12, gap: 6 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <Bubble m={item} mine={item.user_id === user?.id} />}
        />
      )}

      <View style={{ backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line, paddingBottom: emoji ? 0 : insets.bottom }}>
        <View style={[s.row, { padding: 8, alignItems: 'flex-end' }]}>
          <Pressable onPress={attach} accessibilityLabel="Прикрепить файл" style={{ padding: 8 }} disabled={sending}>
            <Ionicons name="attach" size={24} color={C.muted} />
          </Pressable>
          <TextInput style={[s.input, { flex: 1, maxHeight: 120 }]} value={text} onChangeText={setText} placeholder="Сообщение" multiline maxLength={2000}
            onFocus={() => setEmoji(false)} />
          <Pressable onPress={() => { Keyboard.dismiss(); setEmoji((v) => !v); }} accessibilityLabel="Смайлики" style={{ padding: 8 }}>
            <Ionicons name={emoji ? 'keypad' : 'happy-outline'} size={24} color={C.muted} />
          </Pressable>
          <Pressable onPress={() => send()} accessibilityLabel="Отправить" style={{ padding: 8 }} disabled={sending}>
            {sending ? <ActivityIndicator color={C.primary} /> : <Ionicons name="send" size={22} color={C.primary} />}
          </Pressable>
        </View>
        {emoji && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingBottom: insets.bottom + 8 }}>
            {EMOJI.map((e) => (
              <Pressable key={e} onPress={() => setText((t) => t + e)} style={{ width: '12.5%', alignItems: 'center', paddingVertical: 6 }}>
                <Text style={{ fontSize: 26 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ m, mine }: { m: Message; mine: boolean }) {
  const url = m.file ? photoUrl(m.file)! : null;
  const image = m.file_type === 'image';
  const pad = image ? 8 : 0;
  const [viewing, setViewing] = useState(false);
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', backgroundColor: mine ? C.primary : C.card, borderRadius: 14, paddingHorizontal: image ? 4 : 12, paddingVertical: image ? 4 : 8, borderWidth: mine ? 0 : 1, borderColor: C.line, gap: 6 }}>
      {url && image && (
        <Pressable onPress={() => setViewing(true)} accessibilityLabel="Открыть фото на весь экран">
          <Image source={{ uri: url }} style={{ width: 220, height: 220, borderRadius: 10 }} contentFit="cover" />
        </Pressable>
      )}
      {viewing && m.file && <MediaViewer files={[m.file]} start={0} onClose={() => setViewing(false)} />}
      {url && !image && (
        <Pressable onPress={() => Linking.openURL(url)} style={s.row} accessibilityLabel={`Открыть файл ${m.file_name}`}>
          <Ionicons name="document-text" size={28} color={mine ? '#fff' : C.primary} />
          <Text style={{ color: mine ? '#fff' : C.text, textDecorationLine: 'underline', flexShrink: 1 }} numberOfLines={2}>{m.file_name}</Text>
        </Pressable>
      )}
      {!!m.text && <Text style={{ color: mine ? '#fff' : C.text, fontSize: 15, paddingHorizontal: pad }}>{m.text}</Text>}
      <Text style={{ color: mine ? '#ffe' : C.muted, fontSize: 11, alignSelf: 'flex-end', paddingHorizontal: pad, paddingBottom: image ? 4 : 0 }}>
        {new Date(m.created_at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
  );
}
