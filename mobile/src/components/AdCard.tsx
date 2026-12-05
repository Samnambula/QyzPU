import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Ad, photoUrl } from '@/lib/api';
import { CITIES, DISTRICT, isExternal, SOURCE } from '@/lib/catalog';
import { ago, attrsText, C, CATEGORY, money, s } from '@/lib/ui';

export function CategoryBadge({ category }: { category: Ad['category'] }) {
  const c = CATEGORY[category];
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: c.color, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{c.short}</Text>
    </View>
  );
}

/** «OLX», «Telegram»… on ads moved here from another platform. */
export function SourceBadge({ source }: { source?: string }) {
  const p = SOURCE[source ?? 'other'] ?? SOURCE.other;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', borderColor: p.color, borderWidth: 1, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
      <Ionicons name={p.icon} size={11} color={p.color} />
      <Text style={{ color: p.color, fontSize: 11, fontWeight: '700' }}>{p.short}</Text>
    </View>
  );
}

export function Photo({ photo, size }: { photo: string | null; size: number }) {
  return photo ? (
    <Image source={{ uri: photoUrl(photo) }} style={{ width: size, height: size, borderRadius: 10, backgroundColor: C.line }} contentFit="cover" />
  ) : (
    <View style={{ width: size, height: size, borderRadius: 10, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="paw" size={size / 3} color={C.muted} />
    </View>
  );
}

export function AdCard({ ad, right }: { ad: Ad; right?: React.ReactNode }) {
  return (
    <Pressable onPress={() => router.push(`/ad/${ad.id}`)} style={({ pressed }) => [s.card, { flexDirection: 'row', gap: 12, opacity: pressed ? 0.85 : ad.status === 'closed' ? 0.55 : 1 }]}>
      <Photo photo={ad.photo} size={92} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={s.row}>
          <CategoryBadge category={ad.category} />
          {isExternal(ad) && <SourceBadge source={ad.source} />}
          {ad.status === 'closed' && <Text style={s.muted}>закрыто</Text>}
          {right}
        </View>
        <Text style={s.h2} numberOfLines={2}>{ad.title}</Text>
        {!!attrsText(ad.attrs) && <Text style={s.muted} numberOfLines={1}>{attrsText(ad.attrs)}</Text>}
        <Text style={s.muted} numberOfLines={1}>
          {[[ad.city && CITIES[ad.city], (ad.district && DISTRICT[ad.district]?.short) || ad.address].filter(Boolean).join(', '), ago(ad.lost_at ?? ad.created_at)].filter(Boolean).join(' · ')}
        </Text>
        {!!ad.reward && <Text style={{ color: C.primary, fontWeight: '700' }}>Награда {money(ad.reward)}</Text>}
      </View>
    </Pressable>
  );
}
