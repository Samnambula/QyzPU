import { Alert, Linking } from 'react-native';
import { api, Category } from '@/lib/api';
import { SOURCE } from '@/lib/catalog';
import { openChat } from './MatchCard';

type Contact = { phone: string; source: string; source_url: string | null };

/** Button captions by the viewer's own ad: the owner, the finder and the adopter answer different questions. */
export const DECISION_LABELS: Record<Category, { accept: string; reject: string }> = {
  lost: { accept: 'Это мой!', reject: 'Не мой' },
  found: { accept: 'Да, это он', reject: 'Не он' },
  adopt_wish: { accept: 'Хочу его', reject: 'Не подходит' },
  rehome: { accept: 'Да, подходит', reject: 'Не подходит' },
};

/** Saves the decision; a confirmed Lapka pair opens the chat, an external one shows how to reach the author. */
export async function decideMatch(id: number, status: 'confirmed' | 'rejected' | 'new') {
  try {
    const r = await api<{ chat_id?: number; contact?: Contact }>(`/matches/${id}`, { body: { status } });
    if (r.chat_id) openChat(r.chat_id);
    if (r.contact) showContact(r.contact);
  } catch (e: any) {
    Alert.alert('Ошибка', e.message);
  }
}

function showContact(c: Contact) {
  Alert.alert('Объявление с другой площадки', `Автор не пользуется Лапкой — свяжитесь с ним напрямую (${SOURCE[c.source]?.short ?? c.source}).`, [
    ...(c.phone ? [{ text: `Позвонить ${c.phone}`, onPress: () => Linking.openURL(`tel:${c.phone}`) }] : []),
    ...(c.source_url ? [{ text: 'Открыть объявление', onPress: () => Linking.openURL(c.source_url!) }] : []),
    { text: 'Закрыть', style: 'cancel' as const },
  ]);
}
