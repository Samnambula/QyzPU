import { Text, View } from 'react-native';
import { s } from '@/lib/ui';

// Placeholder from step 0: Beka builds import from other platforms here (docs/team/03-beka.md).
export default function Import() {
  return (
    <View style={[s.screen, { padding: 16 }]}>
      <Text style={s.muted}>Скоро здесь можно будет перенести объявление с OLX, Telegram, Instagram или WhatsApp.</Text>
    </View>
  );
}
