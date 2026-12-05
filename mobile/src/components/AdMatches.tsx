import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Ad, api, Category, Match, Reason, Signal } from '@/lib/api';
import { isExternal } from '@/lib/catalog';
import { s } from '@/lib/ui';
import { MatchCard } from './MatchCard';
import { bothMine, decideMatch, DECISION_LABELS, otherSideNote } from './MatchDecision';

type Similar = { ad: Ad; score: number; reasons: Reason[]; signals?: Signal[] };

const OWN_TITLE: Record<Category, [string, string]> = {
  lost: ['Похожие найденные животные', 'Пока совпадений нет. Как только кто-то опубликует похожее животное, придёт уведомление.'],
  found: ['Возможно, его ищет хозяин', 'Пока никто не ищет похожего питомца. Сообщим, когда объявление появится.'],
  adopt_wish: ['Подходящие питомцы', 'Пока никого похожего. Пришлём уведомление, когда появится.'],
  rehome: ['Хотят приютить похожего', 'Пока никто не ищет такого питомца. Сообщим, когда появится.'],
};

/** Matches block of the ad page (owner: David): pairs with buttons for the owner, «Похожие объявления» for others. */
export function AdMatches({ ad, onChanged }: { ad: Ad & { own: boolean; matches: Match[] }; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [similar, setSimilar] = useState<Similar[]>([]);

  useEffect(() => {
    if (ad.own) return;
    api<{ results: Similar[] }>(`/ads/${ad.id}/similar`).then((r) => setSimilar(r.results), () => setSimilar([]));
  }, [ad.id, ad.own]);

  const decide = async (m: Match, status: 'rejected' | 'confirmed') => {
    if (busy) return;
    setBusy(true);
    await decideMatch(m.id, status, bothMine(m, ad.user_id));
    setBusy(false);
    onChanged();
  };

  if (!ad.own) {
    if (!similar.length) return null;
    return (
      <View style={{ marginTop: 16, gap: 16 }}>
        <Text style={s.h2}>Похожие объявления</Text>
        {similar.map((r) => <MatchCard key={r.ad.id} ad={r.ad} score={r.score} reasons={r.reasons} signals={r.signals} />)}
      </View>
    );
  }

  const [title, empty] = OWN_TITLE[ad.category];
  const labels = DECISION_LABELS[ad.category];
  return (
    <View style={{ marginTop: 16, gap: 16 }}>
      <Text style={s.h2}>{title}</Text>
      {ad.matches.length === 0 && <Text style={s.muted}>{empty}</Text>}
      {ad.matches.map((m) => (
        <MatchCard key={m.id} ad={m.other} score={m.score} reasons={m.reasons} signals={m.signals} note={otherSideNote(m, ad.category)}
          rejectLabel={labels.reject} acceptLabel={m.status === 'confirmed' ? `Вы подтвердили · ${isExternal(m.other) ? 'связаться' : 'написать'}` : labels.accept}
          onReject={() => decide(m, 'rejected')} onAccept={() => decide(m, 'confirmed')} />
      ))}
    </View>
  );
}
