import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { CategoryBadge, SourceBadge } from '@/components/AdCard';
import { formatDateTime } from '@/components/DateTimeField';
import { MapView } from '@/components/MapView';
import { AdMatches } from '@/components/AdMatches';
import { openChat } from '@/components/MatchCard';
import { MediaStrip } from '@/components/MediaStrip';
import { Ad, api, isVideo, Match, photoUrl } from '@/lib/api';
import { CITIES, DISTRICT, isExternal, SOURCE } from '@/lib/catalog';
import { shareFlyer } from '@/lib/flyer';
import { attrsText, C, CATEGORY, money, s } from '@/lib/ui';

type Detail = Ad & { own: boolean; matches: Match[] };

export default function AdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ad, setAd] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null); // photo from the gallery shown in the big frame

  const load = useCallback(() => { api<Detail>(`/ads/${id}`).then(setAd, (e) => Alert.alert('Ошибка', e.message)); }, [id]);
  useFocusEffect(load);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e: any) { Alert.alert('Ошибка', e.message); } finally { setBusy(false); }
  };

  if (!ad) return <ActivityIndicator style={{ marginTop: 48 }} color={C.primary} />;
  const adoption = ad.category === 'adopt_wish';
  const external = isExternal(ad);
  const when = ad.lost_at ?? ad.created_at;

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 48 }}>
      <Stack.Screen options={{ title: CATEGORY[ad.category].short }} />
      {(shown ?? ad.photo) && <Image source={{ uri: photoUrl(shown ?? ad.photo) }} style={{ width: '100%', aspectRatio: 1 }} contentFit="cover" />}
      {!!ad.media?.length && (
        <View style={{ paddingHorizontal: 16 }}>
          {/* The main photo first, so the owner can go back to it; a video opens in the phone's player. */}
          <MediaStrip files={[...(ad.photo ? [ad.photo] : []), ...ad.media]} selected={shown ?? ad.photo}
            onOpen={(f) => (isVideo(f) ? Linking.openURL(photoUrl(f)!) : setShown(f))} />
        </View>
      )}
      <View style={{ padding: 16, gap: 10 }}>
        <View style={s.row}>
          <CategoryBadge category={ad.category} />
          {external && <SourceBadge source={ad.source} />}
          {ad.status === 'closed' && <Text style={s.muted}>Объявление закрыто</Text>}
        </View>
        <Text style={s.h1}>{ad.title}</Text>
        <View style={[s.row, { flexWrap: 'wrap', columnGap: 14 }]}>
          {!!ad.city && (
            <View style={s.row}><Ionicons name="business-outline" size={16} color={C.primary} /><Text style={[s.text, { fontWeight: '600' }]}>{CITIES[ad.city] ?? ad.city}</Text></View>
          )}
          {!!ad.district && (
            <View style={s.row}><Ionicons name="location" size={16} color={C.primary} /><Text style={[s.text, { fontWeight: '600' }]}>{DISTRICT[ad.district]?.name ?? ad.district}</Text></View>
          )}
          <View style={s.row}>
            <Ionicons name="calendar" size={16} color={C.primary} />
            <Text style={[s.text, { fontWeight: '600' }]}>
              {ad.lost_at ? (ad.category === 'lost' ? 'Потерялся ' : ad.category === 'found' ? 'Найден ' : '') : 'Опубликовано '}{formatDateTime(new Date(when))}
            </Text>
          </View>
        </View>
        {external && (
          <View style={[s.card, { gap: 8, backgroundColor: '#F1F3F5' }]}>
            <Text style={[s.text, { fontWeight: '700' }]}>Перенесено с {SOURCE[ad.source ?? 'other']?.name ?? 'другой площадки'}</Text>
            <Text style={s.muted}>Автор этого объявления не пользуется Лапкой: свяжитесь с ним по телефону или в исходном посте.</Text>
            {!!ad.source_url && (
              <Pressable style={s.btnGhost} onPress={() => Linking.openURL(ad.source_url!).catch(() => Alert.alert('Не удалось открыть ссылку'))}>
                <Ionicons name="open-outline" size={18} color={C.text} /><Text style={s.btnGhostText}>Открыть оригинал</Text>
              </Pressable>
            )}
          </View>
        )}
        {!!ad.reward && <Text style={{ fontSize: 18, fontWeight: '800', color: C.primary }}>Награда {money(ad.reward)}</Text>}
        {!!attrsText(ad.attrs) && <Text style={[s.text, { fontWeight: '600' }]}>{attrsText(ad.attrs)}</Text>}
        {!!ad.description && <Text style={s.text}>{ad.description}</Text>}
        {!!ad.address && <Text style={s.muted}>📍 {ad.address}</Text>}
        {ad.lat != null && ad.lng != null && (
          <View style={{ height: 180, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.line }} pointerEvents="none">
            <MapView center={{ lat: ad.lat, lng: ad.lng }} markers={[{ id: ad.id, lat: ad.lat, lng: ad.lng, color: CATEGORY[ad.category].color, title: ad.title }]} />
          </View>
        )}

        {!!ad.phone && (
          <Pressable style={s.btnGhost} onPress={() => Linking.openURL(`tel:${ad.phone}`)}>
            <Ionicons name="call" size={18} color={C.text} /><Text style={s.btnGhostText}>{ad.phone}</Text>
          </Pressable>
        )}
        {/* An ad from another platform has no author in the app to chat with. */}
        {!ad.own && !external && (
          <Pressable style={s.btn} disabled={busy} onPress={() => act(async () => openChat((await api<{ id: number }>(`/ads/${ad.id}/chat`, { body: {} })).id))}>
            <Ionicons name="chatbubbles" size={18} color="#fff" /><Text style={s.btnText}>Написать</Text>
          </Pressable>
        )}
        {!adoption && (
          <Pressable style={s.btnGhost} disabled={busy} onPress={() => act(() => shareFlyer(ad))}>
            <Ionicons name="document-text" size={18} color={C.text} /><Text style={s.btnGhostText}>Создать листовку (PDF)</Text>
          </Pressable>
        )}
        {ad.own && (
          <Pressable style={s.btnGhost} onPress={() => router.push({ pathname: '/new', params: { id: String(ad.id) } })}>
            <Ionicons name="create" size={18} color={C.text} /><Text style={s.btnGhostText}>Редактировать</Text>
          </Pressable>
        )}
        {ad.own && (
          <Pressable style={s.btnGhost} disabled={busy}
            onPress={() => act(async () => { await api(`/ads/${ad.id}`, { method: 'PATCH', body: { status: ad.status === 'active' ? 'closed' : 'active' } }); load(); })}>
            <Text style={s.btnGhostText}>{ad.status === 'active' ? (ad.category === 'lost' ? 'Питомец нашёлся — закрыть' : 'Закрыть объявление') : 'Открыть снова'}</Text>
          </Pressable>
        )}
        {ad.own && (
          <Pressable style={[s.btnGhost, { borderColor: C.bad }]} disabled={busy} onPress={() => Alert.alert(
            'Удалить объявление?',
            'Объявление, его фото, совпадения и переписка по нему будут удалены навсегда. Это нельзя отменить.',
            [{ text: 'Отмена', style: 'cancel' }, {
              text: 'Удалить', style: 'destructive',
              onPress: () => act(async () => { await api(`/ads/${ad.id}`, { method: 'DELETE' }); router.back(); }),
            }],
          )}>
            <Ionicons name="trash" size={18} color={C.bad} /><Text style={[s.btnGhostText, { color: C.bad }]}>Удалить объявление</Text>
          </Pressable>
        )}
        <Pressable style={[s.row, { justifyContent: 'center', paddingVertical: 8 }]}
          onPress={() => router.push({ pathname: '/support', params: { ad_id: String(ad.id) } })}>
          <Ionicons name="help-buoy" size={18} color={C.muted} />
          <Text style={[s.muted, { textDecorationLine: 'underline' }]}>{ad.own ? 'Проблема с объявлением? Напишите в поддержку' : 'Пожаловаться или написать в поддержку'}</Text>
        </Pressable>

        <AdMatches ad={ad} onChanged={load} />
      </View>
    </ScrollView>
  );
}
