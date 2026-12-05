import { Alert, Linking } from 'react-native';
import { api, Category, Match } from '@/lib/api';
import { SOURCE } from '@/lib/catalog';
import { openChat } from './MatchCard';

type Contact = { phone: string; source: string; source_url: string | null };

// Round 2: each side decides for itself. `other_status` goes into Match in lib/api.ts with contract v1.2 (integrator).
export type SidedMatch = Match & { other_status?: 'new' | 'confirmed' | 'rejected' };

/** What the other side's «yes» means to the viewer, by the viewer's own ad. */
const OTHER_CONFIRMED: Record<Category, string> = {
  lost: 'Нашедший считает, что это ваш питомец',
  found: 'Хозяин считает, что это его питомец',
  adopt_wish: 'Хозяин питомца готов отдать его вам',
  rehome: 'Этот человек хочет приютить вашего питомца',
};
export const otherSideNote = (m: SidedMatch, myCategory: Category) => (m.other_status === 'confirmed' ? OTHER_CONFIRMED[myCategory] : undefined);

/** Both ads of the pair are the viewer's: their own ad and a post they imported. */
export const bothMine = (m: Match, myUserId?: number) => myUserId != null && m.other?.user_id === myUserId;

/** Button captions by the viewer's own ad: the owner, the finder and the adopter answer different questions. */
export const DECISION_LABELS: Record<Category, { accept: string; reject: string }> = {
  lost: { accept: 'Это мой!', reject: 'Не мой' },
  found: { accept: 'Да, это он', reject: 'Не он' },
  adopt_wish: { accept: 'Хочу его', reject: 'Не подходит' },
  rehome: { accept: 'Да, подходит', reject: 'Не подходит' },
};

/** Saves the decision; a confirmed Lapka pair opens the chat, an external one shows how to reach the author. */
export async function decideMatch(id: number, status: 'confirmed' | 'rejected' | 'new', ownPair = false) {
  try {
    const r = await api<{ chat_id?: number; contact?: Contact }>(`/matches/${id}`, { body: { status } });
    if (r.chat_id) openChat(r.chat_id);
    if (r.contact) showContact(r.contact, ownPair);
  } catch (e: any) {
    Alert.alert('Ошибка', e.message);
  }
}

function showContact(c: Contact, ownPair: boolean) {
  const [title, text] = ownPair
    ? ['Оба объявления ваши', 'Свяжитесь с автором поста по телефону или ссылке.']
    : ['Объявление с другой площадки', `Автор не пользуется Лапкой — свяжитесь с ним напрямую (${SOURCE[c.source]?.short ?? c.source}).`];
  Alert.alert(title, text, [
    ...(c.phone ? [{ text: `Позвонить ${c.phone}`, onPress: () => Linking.openURL(`tel:${c.phone}`) }] : []),
    ...(c.source_url ? [{ text: 'Открыть объявление', onPress: () => Linking.openURL(c.source_url!) }] : []),
    { text: 'Закрыть', style: 'cancel' as const },
  ]);
}
