import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Ad, Reason } from '@/lib/api';
import { C, s } from '@/lib/ui';
import { AdCard } from './AdCard';

/** A suggested ad with the reasons it matched; optional accept / reject actions. */
export function MatchCard({ ad, score, reasons, onReject, onAccept, acceptLabel = 'Это мой!', rejectLabel = 'Не мой' }: {
  ad: Ad; score: number; reasons: Reason[];
  onReject?: () => void; onAccept?: () => void; acceptLabel?: string; rejectLabel?: string;
}) {
  const pct = Math.round(score * 100);
  return (
    <View style={{ gap: 8 }}>
      <AdCard ad={ad} right={<Text style={{ marginLeft: 'auto', fontWeight: '800', color: pct >= 70 ? C.ok : C.primary }}>{pct}%</Text>} />
      <View style={{ paddingHorizontal: 6, gap: 3 }}>
        <Text style={[s.muted, { fontWeight: '600' }]}>Почему похоже:</Text>
        {reasons.map((r, i) => (
          <View key={i} style={s.row}>
            <Ionicons name={r.ok ? 'checkmark-circle' : 'close-circle'} size={16} color={r.ok ? C.ok : C.bad} />
            <Text style={s.muted}>{r.text}</Text>
          </View>
        ))}
      </View>
      {(onReject || onAccept) && (
        <View style={[s.row, { gap: 10 }]}>
          {onReject && (
            <Pressable style={[s.btnGhost, { flex: 1 }]} onPress={onReject}>
              <Ionicons name="close" size={18} color={C.text} /><Text style={s.btnGhostText}>{rejectLabel}</Text>
            </Pressable>
          )}
          {onAccept && (
            <Pressable style={[s.btn, { flex: 1, backgroundColor: C.ok }]} onPress={onAccept}>
              <Ionicons name="chatbubbles" size={18} color="#fff" /><Text style={s.btnText}>{acceptLabel}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

export const openChat = (chatId: number) => router.push(`/chat/${chatId}`);
