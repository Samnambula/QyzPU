import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { AdCard } from '@/components/AdCard';
import { CreateFab } from '@/components/CreateFab';
import { activeFilters, CATEGORIES, DEFAULT_FILTERS, Filters, FilterSheet } from '@/components/FilterSheet';
import { Ad, api } from '@/lib/api';
import { C, s } from '@/lib/ui';

function Pill({ label, on, onPress, icon }: { label: string; on?: boolean; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[s.row, { gap: 4, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primary : C.card }]}>
      <Text style={{ color: on ? '#fff' : C.text, fontSize: 14, fontWeight: on ? '700' : '500' }}>{label}</Text>
      {icon && <Ionicons name={icon} size={14} color={on ? '#fff' : C.muted} />}
    </Pressable>
  );
}

export default function Feed() {
  const [q, setQ] = useState('');
  const [query, setQuery] = useState(''); // debounced q
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sheet, setSheet] = useState(false);
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [ads, setAds] = useState<Ad[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const needsLocation = filters.radius > 0 || filters.sort === 'near';
  useEffect(() => {
    if (!needsLocation || here) return;
    Location.requestForegroundPermissionsAsync().then(async ({ granted }) => {
      const p = granted && ((await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({})));
      if (p) setHere({ lat: p.coords.latitude, lng: p.coords.longitude });
      else Alert.alert('Нет доступа к геолокации', 'Фильтр по расстоянию не применится.');
    });
  }, [needsLocation, here]);

  const load = useCallback(async () => {
    const f = filters;
    const p: Record<string, string> = {};
    if (f.category !== 'all') p.category = f.category;
    if (query) p.q = query;
    if (f.city) p.city = f.city;
    if (f.district) p.district = f.district;
    if (f.source !== 'all') p.source = f.source;
    if (f.species) p.species = f.species;
    if (f.size != null) p.size = String(f.size);
    if (f.colors.length) p.colors = f.colors.join(',');
    if (f.fur) p.fur = f.fur;
    if (f.reward) p.reward = '1';
    if (f.period !== 'all') p.since = String(Date.now() - Number(f.period) * 864e5);
    if (f.sort !== 'new') p.sort = f.sort;
    if (here && needsLocation) Object.assign(p, { lat: String(here.lat), lng: String(here.lng), ...(f.radius ? { radius: String(f.radius) } : {}) });
    setLoading(true);
    try {
      setAds(await api<Ad[]>(`/ads?${new URLSearchParams(p)}`));
      setError('');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [query, filters, here, needsLocation]);

  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  // Reloads on focus (new ads after creating one) and whenever the filters change.
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const active = activeFilters(filters);
  const patch = (p: Partial<Filters>) => setFilters((f) => ({ ...f, ...p }));

  return (
    <View style={s.screen}>
      <FlatList
        data={ads}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 96 }}
        refreshing={loading}
        onRefresh={load}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 10 }}>
            <View style={[s.row, { gap: 8 }]}>
              <View style={[s.input, s.row, { flex: 1, paddingVertical: 4 }]}>
                <Ionicons name="search" size={18} color={C.muted} />
                <TextInput style={{ flex: 1, fontSize: 15, paddingVertical: 6 }} value={q} onChangeText={setQ}
                  placeholder="Рыжий кот с белой грудкой" returnKeyType="search" clearButtonMode="while-editing" />
                {/* Like Google Lens: search by photo and description. */}
                <Pressable onPress={() => router.push('/smart-search')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Умный поиск по фото"
                  style={{ borderLeftWidth: 1, borderColor: C.line, paddingLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                  <Ionicons name="camera-outline" size={22} color={C.primary} />
                  <Ionicons name="sparkles" size={12} color={C.primary} style={{ marginTop: -12 }} />
                </Pressable>
              </View>
              <Pressable onPress={() => setSheet(true)} accessibilityLabel={`Фильтры${active.length ? `, выбрано ${active.length}` : ''}`}
                style={[s.input, s.row, { gap: 6, borderColor: active.length ? C.primary : C.line }]}>
                <Ionicons name="options" size={20} color={active.length ? C.primary : C.text} />
                <Text style={{ fontWeight: '600', color: active.length ? C.primary : C.text }}>Фильтры</Text>
                {active.length > 0 && (
                  <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                    <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{active.length}</Text>
                  </View>
                )}
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {Object.entries(CATEGORIES).map(([k, label]) => <Pill key={k} label={label} on={filters.category === k} onPress={() => patch({ category: k })} />)}
            </ScrollView>

            {active.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
                {active.map((a) => <Pill key={a.label} label={a.label} icon="close" onPress={() => patch(a.reset)} />)}
                <Pressable onPress={() => setFilters({ ...DEFAULT_FILTERS, category: filters.category })} hitSlop={8}>
                  <Text style={{ color: C.primary, fontWeight: '600' }}>Сбросить всё</Text>
                </Pressable>
              </ScrollView>
            )}

            <Pressable onPress={() => router.push('/import')} accessibilityRole="button"
              style={[s.card, s.row, { paddingVertical: 10, borderStyle: 'dashed', borderColor: C.primary }]}>
              <Ionicons name="git-pull-request" size={20} color={C.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.text }}>Добавить с другой площадки</Text>
                <Text style={s.muted}>Видели пост в OLX, Telegram, Instagram или WhatsApp? Перенесите — мы поищем совпадения</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>

            {!loading && !error && <Text style={s.muted}>Найдено: {ads.length}</Text>}
          </View>
        }
        ListEmptyComponent={!loading ? <Text style={[s.muted, { textAlign: 'center', marginTop: 32 }]}>{error || 'Ничего не нашлось — попробуйте ослабить фильтры'}</Text> : undefined}
        renderItem={({ item }) => <AdCard ad={item} />}
      />
      <CreateFab />
      <FilterSheet visible={sheet} value={filters} onApply={setFilters} onClose={() => setSheet(false)} />
    </View>
  );
}
