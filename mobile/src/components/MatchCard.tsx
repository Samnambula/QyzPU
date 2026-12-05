import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Ad, Reason, Signal } from '@/lib/api';
import { C, s } from '@/lib/ui';
import { AdCard } from './AdCard';

/** A suggested ad with the reasons it matched; optional accept / reject actions and a note (e.g. the other side said yes). */
export function MatchCard({ ad, score, reasons, signals, onReject, onAccept, acceptLabel = 'Это мой!', rejectLabel = 'Не мой', note }: {
  ad: Ad; score: number; reasons: Reason[]; signals?: Signal[];
  onReject?: () => void; onAccept?: () => void; acceptLabel?: string; rejectLabel?: string; note?: string;
}) {
  const pct = Math.round(score * 100);
  return (
    <View style={{ gap: 8 }}>
      <AdCard ad={ad} right={<Text style={{ marginLeft: 'auto', fontWeight: '800', color: pct >= 70 ? C.ok : C.primary }}>{pct}%</Text>} />
      {note && (
        <View style={[s.row, { backgroundColor: '#EBFBEE', borderRadius: 10, padding: 10 }]}>
          <Ionicons name="checkmark-circle" size={18} color={C.ok} />
          <Text style={[s.text, { flex: 1, color: C.ok, fontWeight: '600' }]}>{note}</Text>
        </View>
      )}
      <View style={{ paddingHorizontal: 6, gap: 3 }}>
        <Text style={[s.muted, { fontWeight: '600' }]}>Почему похоже:</Text>
        {signals?.length ? [...signals].sort((x, y) => y.weight - x.weight).map((sg) => (
          <View key={sg.key} style={[s.row, { alignItems: 'center' }]}>
            <View style={{ width: 44, height: 6, borderRadius: 3, backgroundColor: C.line, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(sg.value * 100)}%`, height: '100%', backgroundColor: sg.ok ? C.ok : C.bad }} />
            </View>
            <Text style={[s.muted, { flex: 1, color: sg.ok ? C.text : C.bad }]}>{sg.text}</Text>
          </View>
        )) : reasons.map((r, i) => (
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
