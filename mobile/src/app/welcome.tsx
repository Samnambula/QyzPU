import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/lib/auth';
import { C, s } from '@/lib/ui';

const RULES = [
  'Не сообщайте никому коды из SMS — сотрудники «Лапки» их никогда не спрашивают.',
  'Не отправляйте в чатах данные банковских карт, пароли, ИИН и фото документов.',
  'Не указывайте в объявлении домашний адрес — достаточно района или ориентира.',
  'Не переводите предоплату «за находку» незнакомцам: сначала убедитесь, что питомец ваш.',
  'Встречайтесь в людных местах и сообщайте о подозрительных сообщениях.',
];

function Check({ on, onPress, children }: { on: boolean; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[s.row, { alignItems: 'flex-start', gap: 10, paddingVertical: 6 }]}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? C.primary : C.muted} />
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

export default function Welcome() {
  const { acceptConsent, policyAccepted: privacy, setPolicyAccepted } = useAuth();
  const [cookies, setCookies] = useState(false);

  return (
    <SafeAreaView style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
        <View style={{ alignItems: 'center', gap: 6, marginTop: 12 }}>
          <Logo size={110} />
          <Text style={[s.h1, { fontSize: 26 }]}>Добро пожаловать в Лапку</Text>
        </View>

        <View style={[s.card, { borderColor: C.bad, gap: 10 }]}>
          <View style={s.row}>
            <Ionicons name="shield-checkmark" size={22} color={C.bad} />
            <Text style={[s.h2, { flex: 1 }]}>Берегите свои личные данные</Text>
          </View>
          {RULES.map((r) => (
            <View key={r} style={[s.row, { alignItems: 'flex-start' }]}>
              <Text style={{ color: C.bad, fontWeight: '800' }}>•</Text>
              <Text style={[s.text, { flex: 1 }]}>{r}</Text>
            </View>
          ))}
        </View>

        <View style={[s.card, { gap: 4 }]}>
          <Check on={privacy} onPress={() => setPolicyAccepted(!privacy)}>
            <Text style={s.text}>
              Я ознакомлен(а) с{' '}
              <Link href="/privacy" style={{ color: C.primary, fontWeight: '700', textDecorationLine: 'underline' }}>Политикой конфиденциальности</Link>
              {' '}и согласен(на) на обработку моих персональных данных.
            </Text>
          </Check>
          <Check on={cookies} onPress={() => setCookies((v) => !v)}>
            <Text style={s.text}>
              Я согласен(на) на использование cookie и локального хранилища устройства — только для входа и работы приложения, без рекламы и трекинга.
            </Text>
          </Check>
        </View>

        <Pressable style={[s.btn, { opacity: privacy && cookies ? 1 : 0.5 }]} disabled={!privacy || !cookies} onPress={acceptConsent}>
          <Text style={s.btnText}>Принять и продолжить</Text>
        </Pressable>
        <Text style={[s.muted, { textAlign: 'center' }]}>Без согласия пользоваться сервисом нельзя: он хранит ваш телефон и объявления.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
