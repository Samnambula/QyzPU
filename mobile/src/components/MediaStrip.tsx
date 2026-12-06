import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { createVideoPlayer, useVideoPlayer, VideoView, type VideoThumbnail } from 'expo-video';
import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isVideo, photoUrl } from '@/lib/api';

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

function Player({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => p.play());
  return <VideoView player={player} nativeControls contentFit="contain" style={{ width: '100%', height: '100%' }} />;
}

/** A video that plays right here: a frame with a play icon until tapped. Stops when its slide is swiped away. */
function InlineVideo({ uri, active }: { uri: string; active: boolean }) {
  const [playing, setPlaying] = useState(false);
  if (playing && active) return <Player uri={uri} />; // swiped away → the player unmounts and the sound stops
  return (
    <Pressable onPress={() => setPlaying(true)} accessibilityLabel="Смотреть видео"
      style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <VideoPreview uri={uri} big />
    </Pressable>
  );
}

/** Full screen, on top of the app: swipe between photos and videos, photos fit the screen, videos play in place. */
export function MediaViewer({ files, start, onClose }: { files: string[]; start: number; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(start);
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <FlatList data={files} keyExtractor={(f) => f} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          initialScrollIndex={start} getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item, index: i }) => (
            <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
              {isVideo(item) ? <InlineVideo uri={photoUrl(item)!} active={i === index} />
                : <Image source={{ uri: photoUrl(item) }} style={{ width: '100%', height: '100%' }} contentFit="contain" />}
            </View>
          )} />
        <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: '#fff', fontWeight: '600' }}>{files.length > 1 ? `${index + 1} / ${files.length}` : ''}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Закрыть"
            style={{ backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 18, padding: 6 }}>
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** All photos and videos of an ad, one per screen width: swipe sideways, dots show which one. A photo opens full screen, a video plays here. */
export function MediaCarousel({ files }: { files: string[] }) {
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  if (!files.length) return null;
  return (
    <View>
      <FlatList data={files} keyExtractor={(f) => f} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index: i }) => (
          <View style={{ width, aspectRatio: 1, backgroundColor: '#212529' }}>
            {isVideo(item) ? <InlineVideo uri={photoUrl(item)!} active={i === index && viewing == null} /> : (
              <Pressable onPress={() => setViewing(i)} accessibilityLabel="Открыть фото на весь экран" style={{ flex: 1 }}>
                <Image source={{ uri: photoUrl(item) }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
              </Pressable>
            )}
          </View>
        )} />
      {files.length > 1 && (
        <View pointerEvents="none" accessibilityLabel={`${index + 1} из ${files.length}`}
          style={{ position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 6, padding: 6, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.35)' }}>
          {files.map((f, i) => <View key={f} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i === index ? '#fff' : 'rgba(255,255,255,0.45)' }} />)}
        </View>
      )}
      {viewing != null && <MediaViewer files={files} start={viewing} onClose={() => setViewing(null)} />}
    </View>
  );
}

/** An ad's extra photos and videos (Ad.media) in a row; tap one to see it full screen (a video plays there). */
export function MediaStrip({ files, onRemove }: { files: string[]; onRemove?: (file: string) => void }) {
  const [viewing, setViewing] = useState<number | null>(null);
  if (!files.length) return null;
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 8 }}>
        {files.map((f, i) => (
          <View key={f}>
            <Pressable onPress={() => setViewing(i)} accessibilityLabel={isVideo(f) ? 'Смотреть видео' : 'Открыть фото'}
              style={{ width: SIZE, height: SIZE, borderRadius: 10, overflow: 'hidden', backgroundColor: '#212529', alignItems: 'center', justifyContent: 'center' }}>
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
      {viewing != null && <MediaViewer files={files} start={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
