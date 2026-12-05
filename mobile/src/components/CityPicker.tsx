import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Modal, Pressable, SectionList, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CITIES, CITY_REGIONS } from '@/lib/catalog';
import { C, s } from '@/lib/ui';

/**
 * A field that opens a searchable list of the 90 cities, grouped by region. The value is the city's key, or its name
 * with `byName` (the profile keeps names). `empty` adds a first choice with no city («Все города», «Не указан»).
 */
export function CityPicker({ value, onChange, empty, byName = false }: {
  value?: string | null; onChange: (v: string | null) => void; empty?: string; byName?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const label = value ? (byName ? value : CITIES[value] ?? value) : empty ?? 'Выберите город';
  const sections = useMemo(() => {
    const t = q.trim().toLowerCase();
    return CITY_REGIONS
      .map(([title, cities]) => ({ title, data: Object.entries(cities).filter(([, n]) => !t || n.toLowerCase().includes(t)) }))
      .filter((sec) => sec.data.length);
  }, [q]);
  const pick = (v: string | null) => { onChange(v); setOpen(false); setQ(''); };

  return (
    <>
      <Pressable style={[s.input, s.row]} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Город: ${label}`}>
        <Ionicons name="location-outline" size={18} color={C.muted} />
        <Text style={[s.text, { flex: 1, color: value ? C.text : C.muted }]}>{label}</Text>
        <Ionicons name="chevron-down" size={18} color={C.muted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={[s.screen, { paddingTop: insets.top }]}>
          <View style={[s.row, { padding: 12, borderBottomWidth: 1, borderColor: C.line }]}>
            <TextInput style={[s.input, { flex: 1 }]} value={q} onChangeText={setQ} placeholder="Найти город" autoFocus clearButtonMode="while-editing" />
            <Pressable onPress={() => setOpen(false)} hitSlop={10} accessibilityLabel="Закрыть"><Ionicons name="close" size={26} color={C.text} /></Pressable>
          </View>
          <SectionList
            sections={sections}
            keyExtractor={([k]) => k}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            ListHeaderComponent={empty && !q.trim() ? (
              <Pressable style={{ padding: 14, borderBottomWidth: 1, borderColor: C.line }} onPress={() => pick(null)}>
                <Text style={[s.text, { fontWeight: value ? '400' : '700', color: value ? C.text : C.primary }]}>{empty}</Text>
              </Pressable>
            ) : undefined}
            renderSectionHeader={({ section }) => <Text style={[s.label, { paddingHorizontal: 14, marginTop: 10 }]}>{section.title}</Text>}
            renderItem={({ item: [k, n] }) => {
              const on = (byName ? n : k) === value;
              return (
                <Pressable style={[s.row, { paddingHorizontal: 14, paddingVertical: 12 }]} onPress={() => pick(byName ? n : k)} accessibilityState={{ selected: on }}>
                  <Text style={[s.text, { flex: 1, fontWeight: on ? '700' : '400', color: on ? C.primary : C.text }]}>{n}</Text>
                  {on && <Ionicons name="checkmark" size={20} color={C.primary} />}
                </Pressable>
              );
            }}
            ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', marginTop: 32 }]}>Такого города нет в списке</Text>}
          />
        </View>
      </Modal>
    </>
  );
}
