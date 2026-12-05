import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { Chips } from '@/components/AttrEditor';
import { MatchCard } from '@/components/MatchCard';
import { bothMine, decideMatch, DECISION_LABELS, otherSideNote, SidedMatch } from '@/components/MatchDecision';
import { api, Match } from '@/lib/api';
import { s } from '@/lib/ui';

const TABS = { new: 'Новые', confirmed: 'Подтверждённые', rejected: 'Отклонённые' };
type Tab = keyof typeof TABS;
const EMPTY: Record<Tab, string> = {
  new: 'Новых совпадений нет. Когда появится похожее объявление, мы пришлём уведомление.',
  confirmed: 'Вы ещё ничего не подтвердили. Подтвердите совпадение — и откроется чат с автором.',
  rejected: 'Отклонённых нет. Если отклоните совпадение по ошибке, его можно будет вернуть отсюда.',
};

/** «Мои совпадения»: every pair across all of the user's ads, from both sides. */
export default function Matches() {
  const [tab, setTab] = useState<Tab>('new');
  const [list, setList] = useState<Match[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api<Match[]>(`/matches?status=${tab}`).then(setList, () => setList([])).finally(() => setLoading(false));
  }, [tab]);
  useFocusEffect(load);

  const decide = async (m: Match, status: 'confirmed' | 'rejected' | 'new') => {
    await decideMatch(m.id, status, bothMine(m, m.mine?.user_id));
    load();
  };

  return (
    <View style={s.screen}>
      <View style={{ padding: 12 }}>
        <Chips options={TABS} value={tab} onChange={(t) => setTab(t as Tab)} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(m) => String(m.id)}
        refreshing={loading}
        onRefresh={load}
        contentContainerStyle={{ padding: 12, gap: 24, paddingBottom: 48 }}
        ListEmptyComponent={loading ? undefined : <Text style={[s.muted, { textAlign: 'center', marginTop: 32 }]}>{EMPTY[tab]}</Text>}
        renderItem={({ item: m }) => {
          const labels = DECISION_LABELS[m.mine?.category ?? 'lost'];
          const note = otherSideNote(m as SidedMatch, m.mine?.category ?? 'lost');
          return (
            <View style={{ gap: 6 }}>
              {m.mine && (
                <Pressable onPress={() => router.push(`/ad/${m.mine!.id}`)}>
                  <Text style={s.muted} numberOfLines={1}>К вашему объявлению «{m.mine.title}»</Text>
                </Pressable>
              )}
              {tab === 'rejected' ? (
                <MatchCard ad={m.other} score={m.score} reasons={m.reasons} signals={m.signals} note={note} acceptLabel="Вернуть" onAccept={() => decide(m, 'new')} />
              ) : (
                <MatchCard ad={m.other} score={m.score} reasons={m.reasons} signals={m.signals} note={note}
                  acceptLabel={tab === 'confirmed' ? 'Связаться' : labels.accept} rejectLabel={labels.reject}
                  onAccept={() => decide(m, 'confirmed')} onReject={() => decide(m, 'rejected')} />
              )}
            </View>
          );
        }}
      />
    </View>
  );
}
