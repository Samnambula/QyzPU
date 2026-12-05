import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Ad, api, Match } from '@/lib/api';
import { s } from '@/lib/ui';
import { MatchCard, openChat } from './MatchCard';

/** Matches block of the ad page (owner: David). Decides itself what to show for which ad and viewer. */
export function AdMatches({ ad, onChanged }: { ad: Ad & { own: boolean; matches: Match[] }; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const adoption = ad.category === 'adopt_wish';
  if (!ad.own || !(ad.category === 'lost' || adoption)) return null;

  const decide = async (m: Match, status: 'rejected' | 'confirmed') => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api<{ chat_id?: number }>(`/matches/${m.id}`, { body: { status } });
      if (r.chat_id) openChat(r.chat_id);
      onChanged();
    } catch (e: any) {
      Alert.alert('Ошибка', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ marginTop: 16, gap: 16 }}>
      <Text style={s.h2}>{adoption ? 'Подходящие питомцы' : 'Похожие найденные животные'}</Text>
      {ad.matches.length === 0 && (
        <Text style={s.muted}>{adoption ? 'Пока никого похожего. Пришлём уведомление, когда появится.' : 'Пока совпадений нет. Как только кто-то опубликует похожее животное, придёт уведомление.'}</Text>
      )}
      {ad.matches.map((m) => (
        <MatchCard key={m.id} ad={m.other} score={m.score} reasons={m.reasons}
          rejectLabel={adoption ? 'Не подходит' : 'Не мой'} acceptLabel={adoption ? 'Хочу его' : 'Это мой!'}
          onReject={() => decide(m, 'rejected')} onAccept={() => decide(m, 'confirmed')} />
      ))}
    </View>
  );
}
