import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CITIES, DISTRICT, districtShort, SOURCE } from '@/lib/catalog';
import { ATTR, C, CATEGORY, s } from '@/lib/ui';
import { Chips } from './AttrEditor';
import { CityPicker } from './CityPicker';

export type Filters = {
  category: string; species?: string; size?: number; colors: string[]; fur?: string;
  reward: boolean; period: string; radius: number; sort: string; city?: string; district?: string; source: string;
};
export const DEFAULT_FILTERS: Filters = { category: 'all', colors: [], reward: false, period: 'all', radius: 0, sort: 'new', source: 'all' };

export const CATEGORIES: Record<string, string> = { all: 'Все', ...Object.fromEntries(Object.entries(CATEGORY).map(([k, v]) => [k, v.short])) };
export const PERIODS: Record<string, string> = { all: 'За всё время', '1': 'За сутки', '3': 'За 3 дня', '7': 'За неделю', '30': 'За месяц' };
export const RADII: Record<string, string> = { 0: 'Везде', 1: '1 км', 3: '3 км', 5: '5 км', 10: '10 км' };
export const SORTS: Record<string, string> = { new: 'Сначала новые', old: 'Сначала старые', near: 'Ближе ко мне', reward: 'По награде' };
export const SOURCES: Record<string, string> = {
  all: 'Все', lapka: 'Лапка', external: 'С других площадок',
  ...Object.fromEntries(Object.entries(SOURCE).filter(([k]) => k !== 'lapka').map(([k, v]) => [k, v.short])),
};

/** Human labels of the filters that differ from the defaults, each with a way to reset just that one. */
export function activeFilters(f: Filters): { label: string; reset: Partial<Filters> }[] {
  const out: { label: string; reset: Partial<Filters> }[] = [];
  if (f.city) out.push({ label: CITIES[f.city] ?? f.city, reset: { city: undefined, district: undefined } });
  if (f.district) out.push({ label: DISTRICT[f.district]?.name ?? f.district, reset: { district: undefined } });
  if (f.source !== 'all') out.push({ label: SOURCES[f.source], reset: { source: 'all' } });
  if (f.species) out.push({ label: ATTR.species[f.species], reset: { species: undefined } });
  if (f.size != null) out.push({ label: ATTR.size[f.size], reset: { size: undefined } });
  for (const c of f.colors) out.push({ label: ATTR.colors[c], reset: { colors: f.colors.filter((x) => x !== c) } });
  if (f.fur) out.push({ label: ATTR.fur[f.fur], reset: { fur: undefined } });
  if (f.reward) out.push({ label: 'С наградой', reset: { reward: false } });
  if (f.period !== 'all') out.push({ label: PERIODS[f.period], reset: { period: 'all' } });
  if (f.radius) out.push({ label: `В радиусе ${RADII[f.radius]}`, reset: { radius: 0 } });
  if (f.sort !== 'new') out.push({ label: SORTS[f.sort], reset: { sort: 'new' } });
  return out;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 8, marginTop: 18 }}><Text style={s.h2}>{title}</Text>{children}</View>;
}

/** Bottom sheet: edits a draft and applies it on «Показать», like filters on classifieds sites. */
export function FilterSheet({ visible, value, onApply, onClose }: { visible: boolean; value: Filters; onApply: (f: Filters) => void; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [d, setD] = useState(value);
  const set = (p: Partial<Filters>) => setD((x) => ({ ...x, ...p }));
  const toggle = <K extends 'species' | 'size' | 'fur' | 'district'>(k: K, v: Filters[K]) => set({ [k]: d[k] === v ? undefined : v } as Partial<Filters>);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} onShow={() => setD(value)}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel="Закрыть фильтры" />
      <View style={{ maxHeight: '85%', backgroundColor: C.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
        <View style={[s.row, { padding: 16, borderBottomWidth: 1, borderColor: C.line }]}>
          <Text style={[s.h1, { flex: 1 }]}>Фильтры</Text>
          <Pressable onPress={onClose} accessibilityLabel="Закрыть" hitSlop={10}><Ionicons name="close" size={26} color={C.text} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}>
          <Section title="Категория"><Chips options={CATEGORIES} value={d.category} onChange={(category) => set({ category })} /></Section>
          <Section title="Сортировка"><Chips options={SORTS} value={d.sort} onChange={(sort) => set({ sort })} /></Section>
          <Section title="Город">
            {/* Districts are Almaty's: another city drops the district */}
            <CityPicker value={d.city} empty="Все города" onChange={(city) => set({ city: city ?? undefined, district: city === 'almaty' ? d.district : undefined })} />
          </Section>
          {d.city === 'almaty' && <Section title="Район Алматы"><Chips options={districtShort} value={d.district} onChange={(v) => toggle('district', v)} /></Section>}
          <Section title="Площадка"><Chips options={SOURCES} value={d.source} onChange={(source) => set({ source })} /></Section>
          <Section title="Вид животного"><Chips options={ATTR.species} value={d.species} onChange={(v) => toggle('species', v)} /></Section>
          <Section title="Размер"><Chips<number> options={ATTR.size} value={d.size} onChange={(v) => toggle('size', v)} /></Section>
          <Section title="Окрас">
            <Chips options={ATTR.colors} value={d.colors} onChange={(c: string) => set({ colors: d.colors.includes(c) ? d.colors.filter((x) => x !== c) : [...d.colors, c] })} />
          </Section>
          <Section title="Шерсть"><Chips options={ATTR.fur} value={d.fur} onChange={(v) => toggle('fur', v)} /></Section>
          <Section title="Дата"><Chips options={PERIODS} value={d.period} onChange={(period) => set({ period })} /></Section>
          <Section title="Расстояние от меня"><Chips<number> options={RADII} value={d.radius} onChange={(radius) => set({ radius })} /></Section>
          <View style={[s.row, { marginTop: 18, justifyContent: 'space-between' }]}>
            <Text style={s.h2}>Только с наградой</Text>
            <Switch value={d.reward} onValueChange={(reward) => set({ reward })} trackColor={{ true: C.primary }} />
          </View>
        </ScrollView>
        <View style={[s.row, { gap: 10, padding: 16, paddingBottom: 16 + insets.bottom, borderTopWidth: 1, borderColor: C.line }]}>
          <Pressable style={[s.btnGhost, { flex: 1 }]} onPress={() => setD(DEFAULT_FILTERS)}><Text style={s.btnGhostText}>Сбросить</Text></Pressable>
          <Pressable style={[s.btn, { flex: 2 }]} onPress={() => { onApply(d); onClose(); }}><Text style={s.btnText}>Показать</Text></Pressable>
        </View>
      </View>
    </Modal>
  );
}
