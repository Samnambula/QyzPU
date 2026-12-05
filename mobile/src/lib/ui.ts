import { StyleSheet } from 'react-native';
import type { Category } from './api';

export const C = {
  bg: '#F6F4F0', card: '#FFFFFF', text: '#1D1B18', muted: '#6E6A63', line: '#E6E1D8',
  primary: '#E8590C', primaryText: '#FFFFFF', ok: '#2B8A3E', bad: '#C92A2A',
};

export const CATEGORY: Record<Category, { label: string; short: string; color: string; icon: string }> = {
  lost: { label: 'Ищу питомца', short: 'Потерялся', color: '#C92A2A', icon: 'search' },
  found: { label: 'Нашёл животное', short: 'Найден', color: '#2B8A3E', icon: 'paw' },
  rehome: { label: 'Нуждается в доме', short: 'Ищет дом', color: '#1971C2', icon: 'home' },
  adopt_wish: { label: 'Хочу приютить', short: 'Хочу приютить', color: '#9C36B5', icon: 'heart' },
};

// Must mirror server/src/attrs.js keys.
export const ATTR = {
  species: { cat: 'Кошка', dog: 'Собака', bird: 'Птица', rabbit: 'Грызун' } as Record<string, string>,
  size: { 0: 'Маленький', 0.5: 'Небольшой', 1: 'Средний', 1.5: 'Крупноватый', 2: 'Крупный' } as Record<string, string>,
  colors: { black: 'Чёрный', white: 'Белый', gray: 'Серый', ginger: 'Рыжий', brown: 'Коричневый', cream: 'Бежевый', tricolor: 'Трёхцветный', tabby: 'Полосатый' } as Record<string, string>,
  fur: { short: 'Короткая шерсть', long: 'Длинная шерсть' } as Record<string, string>,
};

export function attrsText(a: { species?: string; colors?: string[]; size?: number; fur?: string }) {
  return [a.species && ATTR.species[a.species], a.size != null && ATTR.size[a.size]?.toLowerCase(),
    a.colors?.map((c) => ATTR.colors[c]?.toLowerCase()).join(', '), a.fur && ATTR.fur[a.fur]?.toLowerCase()]
    .filter(Boolean).join(' · ');
}

export function ago(ts: number | null) {
  if (!ts) return '';
  const days = Math.floor((Date.now() - ts) / 864e5);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн. назад`;
  return new Date(ts).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}

export const money = (n: number) => `${n.toLocaleString('ru-RU')} ₸`;

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  card: { backgroundColor: C.card, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: C.line },
  h1: { fontSize: 22, fontWeight: '700', color: C.text },
  h2: { fontSize: 17, fontWeight: '700', color: C.text },
  label: { fontSize: 13, fontWeight: '600', color: C.muted, marginTop: 14, marginBottom: 6 },
  text: { fontSize: 15, color: C.text, lineHeight: 21 },
  muted: { fontSize: 13, color: C.muted },
  input: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: C.text },
  btn: { backgroundColor: C.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  btnText: { color: C.primaryText, fontSize: 15, fontWeight: '700' },
  btnGhost: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.card },
  btnGhostText: { color: C.text, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
