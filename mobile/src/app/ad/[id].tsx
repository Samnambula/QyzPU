import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { CategoryBadge } from '@/components/AdCard';
import { formatDateTime } from '@/components/DateTimeField';
import { MapView } from '@/components/MapView';
import { MatchCard, openChat } from '@/components/MatchCard';
import { Ad, api, Match, photoUrl } from '@/lib/api';
import { shareFlyer } from '@/lib/flyer';
import { attrsText, C, CATEGORY, money, s } from '@/lib/ui';

type Detail = Ad & { own: boolean; matches: Match[] };

export default function AdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [ad, setAd] = useState<Detail | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => { api<Detail>(`/ads/${id}`).then(setAd, (e) => Alert.alert('Ошибка', e.message)); }, [id]);
  useFocusEffect(load);

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e: any) { Alert.alert('Ошибка', e.message); } finally { setBusy(false); }
  };
  const decide = (m: Match, status: 'rejected' | 'confirmed') => act(async () => {
    const r = await api<{ chat_id?: number }>(`/matches/${m.id}`, { body: { status } });
    if (r.chat_id) openChat(r.chat_id);
    load();
  });

  if (!ad) return <ActivityIndicator style={{ marginTop: 48 }} color={C.primary} />;
  const adoption = ad.category === 'adopt_wish';

  return (
    <ScrollView style={s.screen} contentContainerStyle={{ paddingBottom: 48 }}>
      <Stack.Screen options={{ title: CATEGORY[ad.category].short }} />
      {ad.photo && <Image source={{ uri: photoUrl(ad.photo) }} style={{ width: '100%', aspectRatio: 1 }} contentFit="cover" />}
      <View style={{ padding: 16, gap: 10 }}>
        <View style={s.row}>
          <CategoryBadge category={ad.category} />
          {ad.status === 'closed' && <Text style={s.muted}>Объявление закрыто</Text>}
        </View>
        <Text style={s.h1}>{ad.title}</Text>
        {!!ad.reward && <Text style={{ fontSize: 18, fontWeight: '800', color: C.primary }}>Награда {money(ad.reward)}</Text>}
        {!!attrsText(ad.attrs) && <Text style={[s.text, { fontWeight: '600' }]}>{attrsText(ad.attrs)}</Text>}
        {!!ad.description && <Text style={s.text}>{ad.description}</Text>}
        {!!ad.lost_at && <Text style={s.muted}>{ad.category === 'lost' ? 'Потерялся' : 'Найден'}: {formatDateTime(new Date(ad.lost_at))}</Text>}
        {!!ad.address && <Text style={s.muted}>📍 {ad.address}</Text>}
        {ad.lat != null && ad.lng != null && (
          <View style={{ height: 180, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: C.line }} pointerEvents="none">
            <MapView center={{ lat: ad.lat, lng: ad.lng }} markers={[{ id: ad.id, lat: ad.lat, lng: ad.lng, color: CATEGORY[ad.category].color, title: ad.title }]} />
          </View>
        )}

        <Pressable style={s.btnGhost} onPress={() => Linking.openURL(`tel:${ad.phone}`)}>
          <Ionicons name="call" size={18} color={C.text} /><Text style={s.btnGhostText}>{ad.phone}</Text>
        </Pressable>
        {!ad.own && (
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

        {ad.own && (ad.category === 'lost' || adoption) && (
          <View style={{ marginTop: 16, gap: 16 }}>
            <Text style={s.h2}>{adoption ? 'Подходящие питомцы' : 'Похожие найденные животные'}</Text>
            {ad.matches.length === 0 && (
              <Text style={s.muted}>{adoption ? 'Пока никого похожего. Пришлём уведомление, когда появится.' : 'Пока совпадений нет. Как только кто-то опубликует похожее животное, придёт уведомление.'}</Text>
            )}
            {ad.matches.map((m) => (
              <MatchCard key={m.id} ad={m.other} score={m.score} reasons={m.reasons}
                rejectLabel={adoption ? 'Не подходит' : 'Не мой'} acceptLabel={adoption ? 'Хочу его' : 'Это мой!'}
                onReject={() => decide(m, 'rejected')} onAccept={() => decide(m, 'confirmed')} />
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
}
