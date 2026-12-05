import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/lib/auth';
import { C, s } from '@/lib/ui';

// Template text for the hackathon prototype — have a lawyer review it before a real launch.
const SECTIONS: { title: string; points: string[] }[] = [
  { title: 'Общие положения', points: [
    '«Лапка» — сервис для поиска потерянных и найденных животных и для пристройства питомцев.',
    'Политика объясняет, какие данные мы собираем, зачем и как их защищаем.',
    'Документ подготовлен с учётом Закона РК «О персональных данных и их защите».',
    'Пользуясь сервисом, вы подтверждаете, что ознакомились с Политикой и согласны с ней.',
  ] },
  { title: 'Какие данные мы собираем', points: [
    'Имя, номер телефона и город — для входа и связи по объявлениям.',
    'Объявления: фото животного, описание, место и время, размер награды.',
    'Переписка в чатах и прикреплённые к ней файлы.',
    'Геолокация — только когда вы сами отмечаете место или включаете фильтр «рядом со мной».',
  ] },
  { title: 'Зачем мы используем данные', points: [
    'Чтобы показывать объявления и находить похожих животных.',
    'Чтобы присылать уведомления о совпадениях и новых сообщениях.',
    'Чтобы люди могли связаться друг с другом по объявлению.',
    'Мы не продаём данные и не показываем рекламу.',
  ] },
  { title: 'Что видят другие пользователи', points: [
    'В объявлении видны его текст, фото, район и телефон, который вы указали для связи.',
    'Переписка видна только участникам чата.',
  ] },
  { title: 'Как мы защищаем данные', points: [
    'Вход только по одноразовому коду из SMS; код хранится в виде хэша и действует 5 минут.',
    'Сессии хранятся в виде хэшей; кнопка «Выйти» завершает сессию на сервере.',
    'Сообщения в чатах шифруются на сервере (AES-256-GCM).',
    'Ссылки на файлы случайные, их нельзя подобрать.',
    'Число попыток входа и запросов ограничено.',
    'На устройстве токен хранится в защищённом хранилище (Keychain / Keystore).',
  ] },
  { title: 'Cookie и локальное хранилище', points: [
    'Приложение не использует рекламные и аналитические cookie.',
    'На устройстве хранятся только токен входа и отметка о вашем согласии.',
    'Они нужны, чтобы не входить заново при каждом запуске.',
    'Удалить их можно, выйдя из аккаунта или удалив приложение.',
  ] },
  { title: 'Сроки хранения', points: [
    'Объявления — пока вы их не закроете или не удалите аккаунт.',
    'Коды из SMS — 5 минут.',
    'Сессии входа — 30 дней.',
  ] },
  { title: 'Ваши права', points: [
    'Изменить имя и город в профиле.',
    'Закрыть или отредактировать свои объявления.',
    'Отозвать согласие и попросить удалить ваши данные, написав в поддержку.',
  ] },
  { title: 'Безопасность общения', points: [
    'Никогда не сообщайте коды из SMS, данные карт, пароли и ИИН.',
    'Не переводите предоплату незнакомцам «за находку».',
    'Сотрудники сервиса никогда не запрашивают эти данные.',
  ] },
];

export default function Privacy() {
  const { consented, acceptConsent, setPolicyAccepted } = useAuth();
  const insets = useSafeAreaInsets();
  const [accepting, setAccepting] = useState(false);

  // This screen is outside the guarded groups, so it isn't redirected by itself: move on to login once consent is saved.
  useEffect(() => {
    if (accepting && consented) router.replace('/login');
  }, [accepting, consented]);

  // Accepting the whole policy also covers its cookie section (6), so it is the full consent.
  const accept = async () => {
    setPolicyAccepted(true);
    setAccepting(true);
    await acceptConsent();
  };

  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: 24 }}>
        {SECTIONS.map((sec, i) => (
          <View key={sec.title} style={{ gap: 8 }}>
            <Text style={s.h2}>{i + 1}. {sec.title}</Text>
            {sec.points.map((p, j) => (
              <View key={p} style={[s.row, { alignItems: 'flex-start' }]}>
                <Text style={[s.text, { color: C.muted, minWidth: 34 }]}>{i + 1}.{j + 1}.</Text>
                <Text style={[s.text, { flex: 1 }]}>{p}</Text>
              </View>
            ))}
          </View>
        ))}
        <Text style={s.muted}>Редакция от 5 декабря 2026 г.</Text>
      </ScrollView>

      <View style={{ padding: 16, paddingBottom: 16 + insets.bottom, borderTopWidth: 1, borderColor: C.line, backgroundColor: C.card }}>
        {consented ? (
          <View style={[s.row, { justifyContent: 'center', paddingVertical: 12 }]}>
            <Ionicons name="checkmark-circle" size={22} color={C.ok} />
            <Text style={[s.h2, { color: C.ok }]}>Политика принята</Text>
          </View>
        ) : (
          <Pressable style={[s.btn, { opacity: accepting ? 0.6 : 1 }]} onPress={accept} disabled={accepting}>
            <Ionicons name="checkmark" size={20} color="#fff" />
            <Text style={s.btnText}>Принять политику</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
