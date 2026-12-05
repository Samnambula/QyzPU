import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import type { Attrs } from '@/lib/api';
import { attrsText, C, s } from '@/lib/ui';
import type { RecognitionHints } from './AttrEditor';

const NAMES: Record<string, string> = { species: 'вид', colors: 'окрас', fur: 'шерсть', age: 'возраст', breed: 'порода', marks: 'приметы', size: 'размер' };

/** "Распознали: … Проверьте и поправьте" after POST /api/analyze; lists photo guesses the model wasn't sure about. */
export function RecognitionSummary({ attrs, hints }: { attrs: Attrs; hints: RecognitionHints }) {
  const text = attrsText(attrs);
  const unsure = Object.entries(hints.sources ?? {})
    .filter(([k, src]) => src === 'photo' && (hints.confidence?.[k] ?? 1) < 0.5)
    .map(([k]) => NAMES[k] ?? k);
  return (
    <View style={{ marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: C.bg, gap: 4 }} accessibilityLiveRegion="polite">
      <View style={s.row}>
        <Ionicons name={text ? 'checkmark-circle' : 'help-circle'} size={18} color={text ? C.ok : C.muted} />
        <Text style={[s.text, { flex: 1 }]}>{text ? `Распознали: ${text}` : 'Ничего не распознали — отметьте признаки вручную'}</Text>
      </View>
      {!!text && <Text style={s.muted}>Проверьте и поправьте — ниже видно, что взято с фото, а что из текста.</Text>}
      {unsure.length > 0 && <Text style={{ color: C.primary, fontWeight: '600' }}>Не уверены по фото: {unsure.join(', ')}</Text>}
    </View>
  );
}
