import { Pressable, Text, View } from 'react-native';
import { Attrs } from '@/lib/api';
import { ATTR, BREEDS_BY_SPECIES, C, s } from '@/lib/ui';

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

/** Where a recognized value came from and how sure the photo model was (from POST /api/analyze). */
export type RecognitionHints = { confidence?: Record<string, number>; sources?: Record<string, 'photo' | 'text' | 'both'> };

const UNSURE = 0.5;

/** "по фото · 87%" / "из текста" next to a section title; orange "проверьте" when the photo guess is weak. */
function Title({ title, k, hints }: { title: string; k: string; hints?: RecognitionHints }) {
  const source = hints?.sources?.[k];
  const conf = hints?.confidence?.[k];
  const fromPhoto = source === 'photo' || source === 'both';
  const unsure = fromPhoto && source !== 'both' && conf != null && conf < UNSURE;
  const note = !source ? null
    : source === 'text' ? 'из текста'
      : `${source === 'both' ? 'фото + текст' : 'по фото'}${conf != null ? ` · ${Math.round(conf * 100)}%` : ''}`;
  return (
    <View style={[s.row, { marginTop: 14, marginBottom: 6, flexWrap: 'wrap' }]}>
      <Text style={[s.label, { marginTop: 0, marginBottom: 0 }]}>{title}</Text>
      {note && <Text style={{ fontSize: 12, color: C.muted }}>{note}</Text>}
      {unsure && <Text style={{ fontSize: 12, color: C.primary, fontWeight: '700' }}>проверьте</Text>}
    </View>
  );
}

const toggleIn = (list: string[] | undefined, v: string) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v]);

/** Recognized attributes, shown for the user to confirm or correct. Tapping a selected chip clears it. */
export function AttrEditor({ value, onChange, hints }: { value: Attrs; onChange: (a: Attrs) => void; hints?: RecognitionHints }) {
  const toggle = <K extends keyof Attrs>(k: K, v: Attrs[K]) => onChange({ ...value, [k]: value[k] === v ? undefined : v });
  const breeds = value.species ? BREEDS_BY_SPECIES[value.species] : undefined;
  const breedOptions = breeds && Object.fromEntries([...breeds, 'mixed'].map((b) => [b, ATTR.breed[b]]));
  const setSpecies = (sp: string) => {
    const species = value.species === sp ? undefined : sp;
    // A breed belongs to one species: drop it when the species changes ("беспородный" fits any).
    const keepBreed = value.breed === 'mixed' || (species && BREEDS_BY_SPECIES[species]?.includes(value.breed ?? ''));
    onChange({ ...value, species, breed: keepBreed ? value.breed : undefined });
  };
  return (
    <View>
      <Title title="Вид" k="species" hints={hints} />
      <Chips options={ATTR.species} value={value.species} onChange={setSpecies} />
      {breedOptions && (
        <>
          <Title title="Порода" k="breed" hints={hints} />
          <Chips options={breedOptions} value={value.breed} onChange={(v) => toggle('breed', v)} />
        </>
      )}
      <Title title="Возраст" k="age" hints={hints} />
      <Chips options={ATTR.age} value={value.age} onChange={(v) => toggle('age', v as Attrs['age'])} />
      <Title title="Размер" k="size" hints={hints} />
      <Chips<number> options={ATTR.size} value={value.size} onChange={(v) => toggle('size', v)} />
      <Title title="Окрас (можно несколько)" k="colors" hints={hints} />
      <Chips options={ATTR.colors} value={value.colors ?? []} onChange={(c: string) => onChange({ ...value, colors: toggleIn(value.colors, c) })} />
      <Title title="Шерсть" k="fur" hints={hints} />
      <Chips options={ATTR.fur} value={value.fur} onChange={(v) => toggle('fur', v)} />
      <Title title="Приметы (можно несколько)" k="marks" hints={hints} />
      <Chips options={ATTR.marks} value={value.marks ?? []} onChange={(m: string) => onChange({ ...value, marks: toggleIn(value.marks, m) })} />
    </View>
  );
}
