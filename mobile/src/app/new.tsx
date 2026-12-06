import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AttrEditor, Chips, RecognitionHints } from '@/components/AttrEditor';
import { CityPicker } from '@/components/CityPicker';
import { DateTimeField } from '@/components/DateTimeField';
import { ALMATY, MapView } from '@/components/MapView';
import { Ad, api, Attrs, Category, photoForm, photoUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cityCentre, cityKey } from '@/lib/catalog';
import { MediaStrip } from '@/components/MediaStrip';
import { RecognitionSummary } from '@/components/RecognitionSummary';
import { BREEDS_BY_SPECIES, C, CATEGORY, s } from '@/lib/ui';

const CATS = Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [k, v.label]));
const PLACEHOLDER: Record<Category, string> = {
  lost: 'Пропала собака в Бостандыкском районе',
  found: 'Найдена кошка возле ТЦ',
  rehome: 'Отдам кота в добрые руки',
  adopt_wish: 'Хочу взять небольшую рыжую собаку',
};

// POST /api/analyze response (docs/team/CONTRACT.md §4.2).
type Analysis = {
  photo: string | null; attrs: Attrs; fromText: Attrs; fromImage: Attrs;
  confidence: Record<string, number>; sources: Record<string, 'photo' | 'text' | 'both'>; title_suggestion: string | null;
};

const MAX_MEDIA = 10; // server: MAX_MEDIA in routes/ads.js
// Several photos and videos from the gallery; a minute of medium-quality video stays under the server's 50 MB.
const MANY: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, orderedSelection: true, quality: 0.7,
  videoMaxDuration: 60, videoQuality: ImagePicker.UIImagePickerControllerQualityType.Medium,
};

/** Text result over the photo's guesses — the same rule as mergeAttrs/sourcesOf in server/src/attrs.js and routes/recognition.js. */
function withPhotoGuess(fromText: Attrs, fromImage: Attrs) {
  const attrs: Attrs = { ...fromImage, ...fromText };
  const marks = [...new Set([...(fromImage.marks ?? []), ...(fromText.marks ?? [])])];
  if (marks.length) attrs.marks = marks;
  if (attrs.breed && attrs.breed !== 'mixed' && attrs.species && !BREEDS_BY_SPECIES[attrs.species]?.includes(attrs.breed)) delete attrs.breed;
  const sources = Object.fromEntries((Object.keys(attrs) as (keyof Attrs)[]).map((k) => {
    const t = fromText[k] !== undefined, p = fromImage[k] !== undefined;
    return [k, t && p ? 'both' : t ? 'text' : 'photo'] as const;
  }));
  return { attrs, sources };
}

/** Create a new ad, or edit an existing one when opened as /new?id=… */
export default function NewAd() {
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [category, setCategory] = useState<Category>('lost');
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null); // server filename after upload
  const [media, setMedia] = useState<string[]>([]); // extra photos and videos, already uploaded (POST /api/media)
  const [uploading, setUploading] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [attrs, setAttrs] = useState<Attrs>({});
  const [recognized, setRecognized] = useState<Attrs | null>(null); // last /analyze result, for the summary
  const [hints, setHints] = useState<RecognitionHints | undefined>();
  // What CLIP saw on the uploaded photo. "Распознать" again sends only the text, so the photo's part is kept here.
  // shortcut: an ad opened for editing has none (the server doesn't keep it), so there re-analysis is text only.
  const [photoGuess, setPhotoGuess] = useState<Pick<Analysis, 'fromImage' | 'confidence'> | null>(null);
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [reward, setReward] = useState('');
  const [lostAt, setLostAt] = useState(() => new Date());
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState('');
  const [city, setCity] = useState<string | null>(() => cityKey(user?.city) ?? 'almaty');
  const [fetched, setFetched] = useState<{ city: string; at: { lat: number; lng: number } | null } | null>(null);
  const cityCenter = fetched?.city === city ? fetched.at : null; // a centre fetched for another city no longer applies
  const [busy, setBusy] = useState<'analyze' | 'save' | null>(null);

  useEffect(() => {
    if (!id) return;
    api<Ad>(`/ads/${id}`).then((ad) => {
      setCategory(ad.category); setTitle(ad.title); setDescription(ad.description); setAttrs(ad.attrs);
      setPhoto(ad.photo); setMedia(ad.media ?? []); setPhone(ad.phone); setReward(ad.reward ? String(ad.reward) : '');
      if (ad.lost_at) setLostAt(new Date(ad.lost_at));
      if (ad.lat != null && ad.lng != null) setPoint({ lat: ad.lat, lng: ad.lng });
      setAddress(ad.address ?? '');
      if (ad.city) setCity(ad.city);
    }, (e) => Alert.alert('Ошибка', e.message));
  }, [id]);

  // Until a point is picked, the map shows the chosen city (it opens on Almaty).
  useEffect(() => {
    let alive = true;
    if (city && city !== 'almaty') cityCentre(city).then((at) => alive && setFetched({ city, at }));
    return () => { alive = false; };
  }, [city]);

  const withPlace = category !== 'adopt_wish';
  const withTime = category === 'lost' || category === 'found';

  /** Upload photo + text, get suggested attributes. Returns the uploaded filename. */
  const analyze = async (newUri?: string) => {
    // A freshly picked photo is always uploaded; otherwise only if the current one isn't on the server yet.
    const toUpload = newUri ?? (photo ? null : localPhoto);
    setBusy('analyze');
    try {
      const r = await api<Analysis>('/analyze', { form: photoForm(toUpload, { text: `${title} ${description}`, category }) });
      const uploaded = r.photo ?? (newUri ? null : photo);
      setPhoto(uploaded);
      const guess = r.photo ? { fromImage: r.fromImage, confidence: r.confidence } : uploaded ? photoGuess : null;
      setPhotoGuess(guess);
      // Show exactly what was recognized now; the owner corrects it by hand if needed. Merging with the previous
      // chips kept a stale "Собака" next to "Распознали: Кошка" after the text was rewritten.
      const result = !r.photo && guess ? withPhotoGuess(r.fromText, guess.fromImage) : r;
      setAttrs(result.attrs);
      setRecognized(result.attrs);
      setHints({ confidence: guess?.confidence ?? r.confidence, sources: result.sources });
      if (r.title_suggestion) setTitle((t) => t.trim() ? t : r.title_suggestion!); // only fill an empty title
      return uploaded;
    } catch (e: any) {
      Alert.alert('Не удалось распознать', e.message);
      return photo;
    } finally {
      setBusy(null);
    }
  };

  const pickPhoto = async (camera: boolean) => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Нет доступа', camera ? 'Разрешите доступ к камере' : 'Разрешите доступ к фото');
    // The camera takes one square shot; the gallery lets you pick several at once (cropping only works for one).
    const r = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.7, allowsEditing: true, aspect: [1, 1] })
      : await ImagePicker.launchImageLibraryAsync({ ...MANY, selectionLimit: 1 + MAX_MEDIA - media.length });
    if (r.canceled) return;
    // The first photo is the main one (recognition and matching use it), the rest go to «Ещё фото и видео».
    const main = r.assets.find((a) => a.type !== 'video');
    if (main) {
      setLocalPhoto(main.uri);
      setPhoto(null); // if the upload below fails, save() retries it
      analyze(main.uri);
    }
    uploadMedia(r.assets.filter((a) => a !== main));
  };

  /** More photos and videos: uploaded one by one right away, so «Опубликовать» only sends their names. */
  const addMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return Alert.alert('Нет доступа', 'Разрешите доступ к фото');
    const left = MAX_MEDIA - media.length;
    if (left <= 0) return Alert.alert(`Можно добавить до ${MAX_MEDIA} файлов`);
    const r = await ImagePicker.launchImageLibraryAsync({ ...MANY, selectionLimit: left });
    if (!r.canceled) uploadMedia(r.assets);
  };

  const uploadMedia = async (assets: ImagePicker.ImagePickerAsset[]) => {
    for (const a of assets.slice(0, MAX_MEDIA - media.length)) {
      setUploading((n) => n + 1);
      try {
        const { file } = await api<{ file: string }>('/media', { form: photoForm(a.uri, {}, 'file') });
        setMedia((m) => [...m, file]);
      } catch (e: any) {
        Alert.alert('Не удалось загрузить', e.message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const myLocation = async () => {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return Alert.alert('Нет доступа к геолокации');
    const p = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({}));
    pick({ lat: p.coords.latitude, lng: p.coords.longitude });
  };

  const pick = async (p: { lat: number; lng: number }) => {
    setPoint(p);
    const [a] = await Location.reverseGeocodeAsync({ latitude: p.lat, longitude: p.lng }).catch(() => []);
    if (a) setAddress([a.street, a.streetNumber, a.district, a.city].filter(Boolean).join(', '));
  };

  const save = async () => {
    if (!title.trim()) return Alert.alert('Добавьте название');
    if (withTime && !point) return Alert.alert('Отметьте на карте, где видели питомца');
    const uploaded = localPhoto && !photo ? await analyze() : photo;
    setBusy('save');
    try {
      const ad = await api<{ id: number }>(id ? `/ads/${id}` : '/ads', {
        method: id ? 'PUT' : 'POST',
        body: {
          category, city, title, description, phone, attrs, photo: uploaded, media: category === 'adopt_wish' ? [] : media,
          reward: category === 'lost' && reward ? Number(reward.replace(/\D/g, '')) : null,
          lost_at: withTime ? lostAt.getTime() : null,
          lat: withPlace ? point?.lat : null, lng: withPlace ? point?.lng : null, address: withPlace ? address : null,
        },
      });
      if (id) router.back(); else router.replace(`/ad/${ad.id}`);
    } catch (e: any) {
      Alert.alert('Не удалось сохранить', e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      {!!id && <Stack.Screen options={{ title: 'Редактирование' }} />}
      <Text style={s.label}>Что случилось</Text>
      <Chips options={CATS} value={category} onChange={(c) => setCategory(c as Category)} />
      <Text style={s.label}>Город</Text>
      <CityPicker value={city} onChange={(c) => c && setCity(c)} />

      {category !== 'adopt_wish' && (
        <>
          <Text style={s.label}>Фото — по нему ищем похожих</Text>
          {localPhoto || photo ? (
            <Pressable onPress={() => pickPhoto(false)} accessibilityLabel="Заменить фото">
              <Image source={{ uri: localPhoto ?? photoUrl(photo) }} style={{ width: '100%', aspectRatio: 1, borderRadius: 14 }} />
              <Text style={[s.muted, { textAlign: 'center', marginTop: 6 }]}>Нажмите на фото, чтобы заменить</Text>
            </Pressable>
          ) : (
            <View style={[s.row, { gap: 10 }]}>
              <Pressable style={[s.btnGhost, { flex: 1 }]} onPress={() => pickPhoto(true)}><Ionicons name="camera" size={18} /><Text style={s.btnGhostText}>Камера</Text></Pressable>
              <Pressable style={[s.btnGhost, { flex: 1 }]} onPress={() => pickPhoto(false)}><Ionicons name="images" size={18} /><Text style={s.btnGhostText}>Галерея</Text></Pressable>
            </View>
          )}
          {!localPhoto && !photo && <Text style={[s.muted, { marginTop: 6 }]}>В галерее можно выбрать сразу несколько: первое фото станет главным.</Text>}
          <Text style={s.label}>Ещё фото и видео</Text>
          <MediaStrip files={media} onRemove={(f) => setMedia((m) => m.filter((x) => x !== f))} />
          <Pressable style={s.btnGhost} onPress={addMedia} disabled={uploading > 0 || media.length >= MAX_MEDIA}>
            {uploading > 0 ? <ActivityIndicator color={C.primary} /> : <Ionicons name="add-circle-outline" size={18} />}
            <Text style={s.btnGhostText}>{uploading > 0 ? 'Загружаем…' : `Добавить фото или видео (${media.length}/${MAX_MEDIA})`}</Text>
          </Pressable>
        </>
      )}

      <Text style={s.label}>Название</Text>
      <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder={PLACEHOLDER[category]} maxLength={120} />
      <Text style={s.label}>{category === 'adopt_wish' ? 'Какого питомца вы ищете' : 'Описание животного'}</Text>
      <TextInput style={[s.input, { minHeight: 90, textAlignVertical: 'top' }]} value={description} onChangeText={setDescription} multiline maxLength={3000}
        placeholder="Окрас, размер, порода, приметы, ошейник, характер…" />

      <View style={[s.card, { marginTop: 16 }]}>
        <View style={s.row}>
          <Ionicons name="sparkles" size={18} color={C.primary} />
          <Text style={[s.h2, { flex: 1 }]}>Признаки</Text>
          <Pressable onPress={() => analyze()} disabled={!!busy} style={s.row}>
            {busy === 'analyze' ? <ActivityIndicator color={C.primary} /> : <Text style={{ color: C.primary, fontWeight: '700' }}>Распознать</Text>}
          </Pressable>
        </View>
        {recognized && hints ? <RecognitionSummary attrs={recognized} hints={hints} /> : (
          <Text style={[s.muted, { marginTop: 4 }]}>Нажмите «Распознать» — признаки определятся по фото и тексту.</Text>
        )}
        <AttrEditor value={attrs} onChange={setAttrs} hints={hints} />
      </View>

      {withTime && (
        <>
          <Text style={s.label}>{category === 'lost' ? 'Дата и время, когда потерялся' : 'Дата и время, когда нашли'}</Text>
          <DateTimeField value={lostAt} onChange={setLostAt} />
        </>
      )}

      {withPlace && (
        <>
          <Text style={s.label}>{category === 'lost' ? 'Где видели в последний раз' : category === 'found' ? 'Где нашли' : 'Район'} — нажмите на карту</Text>
          <View style={{ height: 240, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.line }}>
            <MapView pick={point} onPick={pick} center={point ?? cityCenter ?? ALMATY} />
          </View>
          <Pressable style={[s.btnGhost, { marginTop: 8 }]} onPress={myLocation}><Ionicons name="locate" size={18} /><Text style={s.btnGhostText}>Моё местоположение</Text></Pressable>
          <TextInput style={[s.input, { marginTop: 8 }]} value={address} onChangeText={setAddress} placeholder="Адрес или ориентир" maxLength={200} />
        </>
      )}

      <Text style={s.label}>Телефон для связи</Text>
      <TextInput style={s.input} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      {category === 'lost' && (
        <>
          <Text style={s.label}>Награда, ₸ (необязательно)</Text>
          <TextInput style={s.input} value={reward} onChangeText={setReward} keyboardType="number-pad" placeholder="Например, 20000" />
        </>
      )}

      <Pressable style={[s.btn, { marginTop: 24, opacity: busy ? 0.6 : 1 }]} onPress={save} disabled={!!busy}>
        {busy === 'save' ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{id ? 'Сохранить изменения' : category === 'adopt_wish' ? 'Опубликовать и подобрать питомца' : 'Опубликовать'}</Text>}
      </Pressable>
    </ScrollView>
  );
}
