import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, ScrollView, View } from 'react-native';
import { isVideo, photoUrl } from '@/lib/api';
import { C } from '@/lib/ui';

const SIZE = 84;

/** An ad's extra photos and videos (Ad.media) in a row. A video shows as a play tile: no thumbnail without expo-video. */
export function MediaStrip({ files, onOpen, onRemove, selected }: {
  files: string[]; onOpen?: (file: string) => void; onRemove?: (file: string) => void; selected?: string | null;
}) {
  if (!files.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
      {files.map((f) => (
        <View key={f}>
          <Pressable onPress={() => onOpen?.(f)} accessibilityLabel={isVideo(f) ? 'Открыть видео' : 'Открыть фото'}
            style={{ width: SIZE, height: SIZE, borderRadius: 10, overflow: 'hidden', backgroundColor: '#212529',
              borderWidth: 2, borderColor: selected === f ? C.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {isVideo(f) ? <Ionicons name="play-circle" size={36} color="#fff" />
              : <Image source={{ uri: photoUrl(f) }} style={{ width: '100%', height: '100%' }} contentFit="cover" />}
          </Pressable>
          {onRemove && (
            <Pressable onPress={() => onRemove(f)} hitSlop={8} accessibilityLabel="Убрать"
              style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 12 }}>
              <Ionicons name="close" size={18} color="#fff" />
            </Pressable>
          )}
        </View>
      ))}
    </ScrollView>
  );
}
