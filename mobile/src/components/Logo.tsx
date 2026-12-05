import { Image } from 'expo-image';
import { C } from '@/lib/ui';

/** Round app logo (snow leopard cub with a raised paw); same picture as the app icon. */
export function Logo({ size = 96 }: { size?: number }) {
  return (
    <Image source={require('@/assets/images/logo.png')} accessibilityLabel="Логотип Лапки"
      style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: C.primary }} />
  );
}
