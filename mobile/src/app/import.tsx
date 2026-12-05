import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AttrEditor, Chips } from '@/components/AttrEditor';
import { CityPicker } from '@/components/CityPicker';
import { DateTimeField } from '@/components/DateTimeField';
import { ALMATY, MapView } from '@/components/MapView';
import { Ad, api, Attrs, Category, photoForm } from '@/lib/api';
import { districtShort, SOURCE } from '@/lib/catalog';
import { C, CATEGORY, s } from '@/lib/ui';

// Answer of POST /api/import/parse (docs/team/CONTRACT.md §4.4).
type Draft = {
  category: Category | null; title: string; description: string; phone: string | null; lost_at: number | null;
  district: string | null; city: string | null; address: string | null; attrs: Attrs; source: string; source_url: string | null;
};

const PLATFORMS = Object.fromEntries(Object.entries(SOURCE).filter(([k]) => k !== 'lapka').map(([k, v]) => [k, v.short]));
const CATEGORIES = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [k, v.short]));

/** Paste a post from OLX/Telegram/Instagram/WhatsApp → check the parsed draft → save it as an ad in the catalog. */
export default function Import() {
  const [text, setText] = useState('');
  const [source, setSource] = useState<string | undefined>();
  const [url, setUrl] = useState('');
  const [d, setD] = useState<Draft | null>(null);
  const [date, setDate] = useState(new Date());
  const [photo, setPhoto] = useState<{ uri: string; name: string } | null>(null);
  const [busy, setBusy] = useState<'parse' | 'photo' | 'save' | null>(null);
  const [dup, setDup] = useState<{ id: number; title: string } | null>(null);
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const set = (p: Partial<Draft>) => setD((x) => x && { ...x, ...p });

  const run = async (what: 'parse' | 'photo' | 'save', fn: () => Promise<void>) => {
    setBusy(what);
    try { await fn(); } catch (e: any) { Alert.alert('Ошибка', e.message); } finally { setBusy(null); }
  };

  const parse = () => run('parse', async () => {
    const { draft, duplicate_of } = await api<{ draft: Draft; duplicate_of: { id: number; title: string } | null }>(
      '/import/parse', { body: { text, source, source_url: url.trim() || undefined } });
    setD(draft);
    setDup(duplicate_of);
    setPoint(null);
    setDate(new Date(draft.lost_at ?? Date.now()));
    if (!draft.category) Alert.alert('Выберите категорию', 'Не удалось понять из текста, потерян питомец или найден.');
  });

  const pickPhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Нет доступа', 'Разрешите доступ к фото');
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
    if (r.canceled) return;
    const uri = r.assets[0].uri;
    run('photo', async () => {
      const a = await api<{ photo: string | null; attrs: Attrs }>('/analyze', { form: photoForm(uri, { text: d?.description }) });
      if (a.photo) setPhoto({ uri, name: a.photo });
      // What came from the text (and the user's edits) wins over the photo's guesses.
      set({ attrs: { ...a.attrs, ...d?.attrs } });
    });
  };

  const myLocation = async () => {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return Alert.alert('Нет доступа к геолокации');
    const p = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({}));
    setPoint({ lat: p.coords.latitude, lng: p.coords.longitude });
  };

  // force: the person says the post only looks like one already in the catalog (POST /ads answers 409 otherwise).
  const save = (force = false) => run('save', async () => {
    if (!d?.category) throw new Error('Выберите категорию');
    const dated = d.category === 'lost' || d.category === 'found';
    const ad = await api<Ad>('/ads', {
      body: { ...d, lost_at: dated ? date.getTime() : null, photo: photo?.name ?? null, phone: d.phone?.trim() || null,
        lat: point?.lat ?? null, lng: point?.lng ?? null, force },
    });
    router.replace(`/ad/${ad.id}`);
  });

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <Text style={s.muted}>
        Хозяин и нашедший часто пишут на разных площадках. Вставьте текст поста — мы разберём его, найдём похожие объявления и сообщим их авторам.
      </Text>
      <Text style={s.label}>Текст объявления</Text>
      <TextInput style={[s.input, { minHeight: 140, textAlignVertical: 'top' }]} multiline value={text} onChangeText={setText}
        placeholder="Скопируйте сюда текст поста целиком, вместе с телефоном" />
      <Text style={s.label}>Площадка</Text>
      <Chips options={PLATFORMS} value={source} onChange={(v: string) => setSource(source === v ? undefined : v)} />
      <Text style={s.label}>Ссылка на пост (необязательно)</Text>
      <TextInput style={s.input} value={url} onChangeText={setUrl} placeholder="https://t.me/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Pressable style={[s.btn, { marginTop: 16, opacity: text.trim() ? 1 : 0.5 }]} disabled={!text.trim() || !!busy} onPress={parse}>
        {busy === 'parse' ? <ActivityIndicator color="#fff" /> : <Ionicons name="sparkles" size={18} color="#fff" />}
        <Text style={s.btnText}>{d ? 'Разобрать заново' : 'Разобрать'}</Text>
      </Pressable>

      {d && dup && (
        <View style={{ marginTop: 16, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.primary, backgroundColor: C.card, gap: 8 }}>
          <Text style={s.h2}>Этот пост уже перенесли</Text>
          <Text style={s.muted}>В каталоге есть «{dup.title}». Копия не нужна: совпадения и уведомления уже работают по нему.</Text>
          <Pressable style={s.btn} onPress={() => router.push(`/ad/${dup.id}`)}>
            <Ionicons name="open-outline" size={18} color="#fff" /><Text style={s.btnText}>Открыть</Text>
          </Pressable>
          <Pressable style={s.btnGhost} disabled={!!busy} onPress={() => save(true)}>
            <Text style={s.btnGhostText}>Это другое животное — сохранить</Text>
          </Pressable>
        </View>
      )}

      {d && (
        <View style={{ marginTop: 24 }}>
          <Text style={s.h2}>Проверьте черновик</Text>
          <Text style={s.label}>Категория</Text>
          <Chips options={CATEGORIES} value={d.category ?? undefined} onChange={(category: string) => set({ category: category as Category })} />
          <Text style={s.label}>Название</Text>
          <TextInput style={s.input} value={d.title} onChangeText={(title) => set({ title })} maxLength={120} />
          <Text style={s.label}>Описание</Text>
          <TextInput style={[s.input, { minHeight: 100, textAlignVertical: 'top' }]} multiline value={d.description} onChangeText={(description) => set({ description })} maxLength={3000} />
          <Text style={s.label}>Телефон автора</Text>
          <TextInput style={s.input} value={d.phone ?? ''} onChangeText={(phone) => set({ phone })} keyboardType="phone-pad" placeholder="Нет в тексте — свяжутся по ссылке" />
          {(d.category === 'lost' || d.category === 'found') && (
            <>
              <Text style={s.label}>{d.category === 'lost' ? 'Когда потерялся' : 'Когда нашли'}</Text>
              <DateTimeField value={date} onChange={setDate} />
            </>
          )}
          <Text style={s.label}>Город</Text>
          {/* Districts are Almaty's: another city drops the district */}
          <CityPicker value={d.city} empty="Не указан" onChange={(city) => set({ city, district: city === 'almaty' ? d.district : null })} />
          {d.city === 'almaty' && (
            <>
              <Text style={s.label}>Район Алматы</Text>
              <Chips options={districtShort} value={d.district ?? undefined} onChange={(v: string) => set({ district: d.district === v ? null : v })} />
            </>
          )}
          <Text style={s.label}>Где видели — нажмите на карту</Text>
          <View style={{ height: 240, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.line }}>
            <MapView pick={point} onPick={setPoint} center={point ?? ALMATY} />
          </View>
          <Pressable style={[s.btnGhost, { marginTop: 8 }]} onPress={myLocation}><Ionicons name="locate" size={18} /><Text style={s.btnGhostText}>Моё местоположение</Text></Pressable>
          {!point && d.district && <Text style={[s.muted, { marginTop: 4 }]}>Отметьте точку, чтобы совпадения учитывали расстояние</Text>}
          <Text style={s.label}>Адрес или ориентир</Text>
          <TextInput style={s.input} value={d.address ?? ''} onChangeText={(address) => set({ address })} maxLength={200} placeholder="ул. Розыбакиева, у ТРЦ" />
          <Text style={s.label}>Приметы</Text>
          <AttrEditor value={d.attrs} onChange={(attrs) => set({ attrs })} />
          <Text style={s.label}>Фото (необязательно)</Text>
          <Pressable style={[s.btnGhost, { justifyContent: 'flex-start', paddingHorizontal: 12 }]} onPress={pickPhoto} disabled={!!busy}>
            {photo ? <Image source={{ uri: photo.uri }} style={{ width: 48, height: 48, borderRadius: 8 }} /> : <Ionicons name="image" size={20} color={C.text} />}
            {busy === 'photo' ? <ActivityIndicator color={C.primary} /> : <Text style={s.btnGhostText}>{photo ? 'Заменить фото' : 'Добавить фото из поста'}</Text>}
          </Pressable>
          <Pressable style={[s.btn, { marginTop: 24 }]} disabled={!!busy} onPress={() => save()}>
            {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Ionicons name="checkmark" size={18} color="#fff" />}
            <Text style={s.btnText}>Сохранить в каталог</Text>
          </Pressable>
        </View>
      )}
    </ScrollView>
  );
}
