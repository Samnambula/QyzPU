import { Pressable, Text, View } from 'react-native';
import { Attrs } from '@/lib/api';
import { ATTR, C, s } from '@/lib/ui';

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: on ? C.primary : C.line, backgroundColor: on ? C.primary : C.card }}>
      <Text style={{ color: on ? '#fff' : C.text, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Chips<T extends string | number>({ options, value, onChange }: { options: Record<string, string>; value: T | T[] | undefined; onChange: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {Object.entries(options).map(([k, label]) => {
        const key = (typeof value === 'number' || (Array.isArray(value) && typeof value[0] === 'number') ? Number(k) : k) as T;
        const on = Array.isArray(value) ? value.includes(key) : value === key;
        return <Chip key={k} label={label} on={on} onPress={() => onChange(key)} />;
      })}
    </View>
  );
}

/** Recognized attributes, shown for the user to confirm or correct. Tapping a selected chip clears it. */
export function AttrEditor({ value, onChange }: { value: Attrs; onChange: (a: Attrs) => void }) {
  const toggle = <K extends keyof Attrs>(k: K, v: Attrs[K]) => onChange({ ...value, [k]: value[k] === v ? undefined : v });
  return (
    <View>
      <Text style={s.label}>Вид</Text>
      <Chips options={ATTR.species} value={value.species} onChange={(v) => toggle('species', v)} />
      <Text style={s.label}>Размер</Text>
      <Chips<number> options={ATTR.size} value={value.size} onChange={(v) => toggle('size', v)} />
      <Text style={s.label}>Окрас (можно несколько)</Text>
      <Chips options={ATTR.colors} value={value.colors ?? []}
        onChange={(c: string) => onChange({ ...value, colors: value.colors?.includes(c) ? value.colors.filter((x) => x !== c) : [...(value.colors ?? []), c] })} />
      <Text style={s.label}>Шерсть</Text>
      <Chips options={ATTR.fur} value={value.fur} onChange={(v) => toggle('fur', v)} />
    </View>
  );
}
