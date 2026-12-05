import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Chips } from '@/components/AttrEditor';
import { MapView } from '@/components/MapView';
import { Ad, api } from '@/lib/api';
import { isExternal } from '@/lib/catalog';
import { CATEGORY, s } from '@/lib/ui';

// Where animals were last seen: lost (last known place) and found (where they were picked up).
const FILTERS = { all: 'Все', lost: 'Потерялись', found: 'Найдены', rehome: 'Ищут дом' };
const PLATFORMS = { all: 'Все площадки', lapka: 'Лапка', external: 'С других площадок' };

export default function MapTab() {
  const [ads, setAds] = useState<Ad[]>([]);
  const [filter, setFilter] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(null);

  useFocusEffect(useCallback(() => { api<Ad[]>('/ads').then(setAds, () => {}); }, []));
  useEffect(() => {
    Location.requestForegroundPermissionsAsync().then(async ({ granted }) => {
      const p = granted && (await Location.getLastKnownPositionAsync());
      if (p) setCenter({ lat: p.coords.latitude, lng: p.coords.longitude });
    });
  }, []);

  const markers = useMemo(() => ads
    .filter((a) => a.lat != null && a.lng != null && a.category !== 'adopt_wish' && (filter === 'all' || a.category === filter)
      && (platform === 'all' || (platform === 'external') === isExternal(a)))
    .map((a) => ({ id: a.id, lat: a.lat!, lng: a.lng!, color: CATEGORY[a.category].color, title: a.title })), [ads, filter, platform]);

  return (
    <View style={s.screen}>
      <View style={{ padding: 12, gap: 8 }}>
        <Chips options={FILTERS} value={filter} onChange={setFilter} />
        <Chips options={PLATFORMS} value={platform} onChange={setPlatform} />
        <Text style={s.muted}>Точки — где питомца видели в последний раз. Нажмите, чтобы открыть объявление.</Text>
      </View>
      <MapView markers={markers} center={center} onMarkerPress={(id) => router.push(`/ad/${id}`)} />
    </View>
  );
}
