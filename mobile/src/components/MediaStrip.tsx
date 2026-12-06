import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { createVideoPlayer, type VideoThumbnail } from 'expo-video';
import { useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { isVideo, photoUrl } from '@/lib/api';
import { C } from '@/lib/ui';

const SIZE = 84;

/** A frame from the video under a play icon; just the icon until the frame is ready or if it can't be made. */
function VideoPreview({ uri, big }: { uri: string; big?: boolean }) {
  const [frame, setFrame] = useState<VideoThumbnail | null>(null);
  useEffect(() => {
    const player = createVideoPlayer(uri);
    let done = false;
    // The frame can be taken once the video has loaded; ask now and again when it reports ready.
    const grab = () => {
      if (done) return;
      player.generateThumbnailsAsync(0.5, { maxWidth: big ? 1080 : SIZE * 3 }).then(([t]) => {
        if (t && !done) { done = true; setFrame(t); }
      }, () => {});
    };
    const sub = player.addListener('statusChange', ({ status }) => status === 'readyToPlay' && grab());
    grab();
    return () => { done = true; sub.remove(); player.release(); };
  }, [uri, big]);
  return (
    <>
      {frame && <Image source={frame} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" />}
      <Ionicons name="play-circle" size={big ? 72 : 36} color="#fff" />
    </>
  );
}

/** All photos and videos of an ad, one per screen width: swipe sideways, dots show which one. A video opens in the phone's player. */
export function MediaCarousel({ files }: { files: string[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  if (!files.length) return null;
  return (
    <View>
      <FlatList data={files} keyExtractor={(f) => f} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <Pressable disabled={!isVideo(item)} onPress={() => Linking.openURL(photoUrl(item)!)} accessibilityLabel={isVideo(item) ? 'Открыть видео' : undefined}
            style={{ width, aspectRatio: 1, backgroundColor: '#212529', alignItems: 'center', justifyContent: 'center' }}>
            {isVideo(item) ? <VideoPreview uri={photoUrl(item)!} big />
              : <Image source={{ uri: photoUrl(item) }} style={{ width: '100%', height: '100%' }} contentFit="cover" />}
          </Pressable>
        )} />
      {files.length > 1 && (
        <View style={{ position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6, padding: 6, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.35)' }}
          accessibilityLabel={`${index + 1} из ${files.length}`}>
          {files.map((f, i) => <View key={f} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === index ? '#fff' : 'rgba(255,255,255,0.45)' }} />)}
        </View>
      )}
    </View>
  );
}

/** An ad's extra photos and videos (Ad.media) in a row; a video shows a frame from it with a play icon. */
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
            {isVideo(f) ? <VideoPreview uri={photoUrl(f)!} />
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
