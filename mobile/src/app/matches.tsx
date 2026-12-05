import { Text, View } from 'react-native';
import { s } from '@/lib/ui';

// Placeholder from step 0: David builds «Мои совпадения» here (docs/team/02-david.md).
export default function Matches() {
  return (
    <View style={[s.screen, { padding: 16 }]}>
      <Text style={s.muted}>Скоро здесь будут все совпадения по вашим объявлениям.</Text>
    </View>
  );
}
