import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Chips } from '@/components/AttrEditor';
import { MatchCard } from '@/components/MatchCard';
import { Ad, api, Attrs, photoForm, Reason, Signal } from '@/lib/api';
import { attrsText, C, s } from '@/lib/ui';

// "I'm looking for" → which ads to search through.
const MODES = { lost: 'Ищу своего питомца', found: 'Нашёл животное', adopt_wish: 'Хочу приютить' };

export default function SmartSearch() {
  const [mode, setMode] = useState<keyof typeof MODES>('lost');
  const [uri, setUri] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ attrs: Attrs; results: { ad: Ad; score: number; reasons: Reason[]; signals?: Signal[] }[] } | null>(null);

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    if (!r.canceled) setUri(r.assets[0].uri);
  };

  const search = async () => {
    if (!uri && !text.trim()) return Alert.alert('Добавьте фото или описание');
    setBusy(true);
    try {
      const { granted } = await Location.getForegroundPermissionsAsync();
      const p = granted ? await Location.getLastKnownPositionAsync() : null;
      setResult(await api('/smart-search', { form: photoForm(uri, { text, category: mode, lat: p?.coords.latitude, lng: p?.coords.longitude }) }));
    } catch (e: any) {
      Alert.alert('Ошибка поиска', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={s.muted}>Загрузите фото и/или опишите животного своими словами — сравним внешность, место и время со всеми объявлениями и объясним каждое совпадение.</Text>
      <Chips options={MODES} value={mode} onChange={(m) => { setMode(m as keyof typeof MODES); setResult(null); }} />
      {mode !== 'adopt_wish' && (
        <Pressable onPress={pick} style={[s.card, { alignItems: 'center', padding: uri ? 0 : 24, overflow: 'hidden' }]}>
          {uri ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 1.4 }} contentFit="cover" />
            : <><Ionicons name="image" size={36} color={C.muted} /><Text style={s.muted}>Выбрать фото</Text></>}
        </Pressable>
      )}
      <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top' }]} multiline value={text} onChangeText={setText}
        placeholder={mode === 'adopt_wish' ? 'Например: небольшая пушистая рыжая кошка' : 'Например: средний рыжий пёс, синий ошейник'} />
      <Pressable style={[s.btn, { opacity: busy ? 0.6 : 1 }]} onPress={search} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <><Ionicons name="sparkles" size={18} color="#fff" /><Text style={s.btnText}>Найти похожих</Text></>}
      </Pressable>

      {result && (
        <View style={{ gap: 16, marginTop: 8 }}>
          {!!attrsText(result.attrs) && <Text style={s.muted}>Распознали: {attrsText(result.attrs)}</Text>}
          <Text style={s.h2}>{result.results.length ? `Найдено: ${result.results.length}` : 'Похожих объявлений пока нет'}</Text>
          {result.results.map((r) => <MatchCard key={r.ad.id} ad={r.ad} score={r.score} reasons={r.reasons} signals={r.signals} />)}
        </View>
      )}
    </ScrollView>
  );
}
