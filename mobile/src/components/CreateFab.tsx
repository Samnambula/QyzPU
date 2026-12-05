import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable } from 'react-native';
import { C } from '@/lib/ui';

/** Round "+" button that opens the new-ad form; parent must be a flex:1 container. */
export function CreateFab() {
  return (
    <Pressable onPress={() => router.push('/new')} accessibilityLabel="Создать объявление" accessibilityRole="button"
      style={{ position: 'absolute', right: 20, bottom: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }}>
      <Ionicons name="add" size={32} color="#fff" />
    </Pressable>
  );
}
