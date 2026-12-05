import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CityPicker } from '@/components/CityPicker';
import { Logo } from '@/components/Logo';
import { API_URL, User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { askNotificationPermission } from '@/lib/notify';
import { C, s } from '@/lib/ui';

// Must match server/src/seed.js. Work only while the server runs with DEMO on.
const DEMO_PASSWORD = 'Lapka2026demo';
const DEMO = [
  { label: 'Аня', login: 'anya@demo.lapka.kz' },
  { label: 'Ерлан', login: 'erlan@demo.lapka.kz' },
  { label: 'Админ', login: 'admin@demo.lapka.kz' },
];

type Mode = 'login' | 'register' | 'verify' | 'sms';
type Codes = { dev_phone_code?: string; dev_email_code?: string };

/** Like api(), but keeps the JSON body of an error (login may answer 403 + need_verify). */
async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `Ошибка ${res.status}`), { data });
  return data;
}

// Mirrors the server rules (server/src/security.js) so the user sees problems while typing; the server still decides.
function passwordChecks(pw: string, again: string) {
  return [
    { ok: pw.length >= 8, text: 'не короче 8 символов' },
    { ok: /\p{L}/u.test(pw) && /\d/.test(pw), text: 'буквы и цифры' },
    { ok: pw.length > 0 && pw === again, text: 'пароли совпадают' },
  ];
}
const emailOk = (e: string) => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-zа-я]{2,}$/i.test(e.trim());
const phoneOk = (p: string) => p.replace(/\D/g, '').length >= 10;

function Field({ label, ...props }: { label: string } & React.ComponentProps<typeof TextInput>) {
  return (
    <>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} placeholderTextColor={C.muted} {...props} />
    </>
  );
}

function PasswordField({ label, value, onChangeText }: { label: string; value: string; onChangeText: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <Text style={s.label}>{label}</Text>
      <View style={[s.input, s.row, { paddingVertical: 0 }]}>
        <TextInput style={{ flex: 1, fontSize: 15, paddingVertical: 10, color: C.text }} value={value} onChangeText={onChangeText}
          secureTextEntry={!shown} autoCapitalize="none" autoComplete="password" textContentType="password" />
        <Pressable onPress={() => setShown((v) => !v)} hitSlop={10} accessibilityLabel={shown ? 'Скрыть пароль' : 'Показать пароль'}>
          <Ionicons name={shown ? 'eye-off' : 'eye'} size={20} color={C.muted} />
        </Pressable>
      </View>
    </>
  );
}

function TextLink({ onPress, children }: { onPress: () => void; children: string }) {
  return <Pressable onPress={onPress} hitSlop={6}><Text style={{ color: C.primary, fontWeight: '600', textAlign: 'center' }}>{children}</Text></Pressable>;
}

function Submit({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy: boolean }) {
  return (
    <Pressable style={[s.btn, { marginTop: 20, opacity: busy || disabled ? 0.5 : 1 }]} onPress={onPress} disabled={busy || disabled}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{label}</Text>}
    </Pressable>
  );
}

export default function Login() {
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  // login
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  // register
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+7');
  const [email, setEmail] = useState('');
  const [again, setAgain] = useState('');
  const [city, setCity] = useState<string | null>('Алматы');
  // verify / sms
  const [codes, setCodes] = useState<Codes>({});
  const [phoneCode, setPhoneCode] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [devSms, setDevSms] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e: any) { Alert.alert('Ошибка', e.message); } finally { setBusy(false); }
  };
  const finish = async (r: { token: string; user: User }) => {
    await askNotificationPermission().catch(() => {});
    await signIn(r);
  };
  const toVerify = (p: string, c: Codes) => {
    setPhone(p); setCodes(c); setPhoneCode(''); setEmailCode(''); setResendIn(60); setMode('verify');
  };

  const doLogin = (l = login, pw = password) => run(async () => {
    try {
      await finish(await post('/auth/login', { login: l.trim(), password: pw }));
    } catch (e: any) {
      if (!e.data?.need_verify) throw e;
      toVerify(e.data.phone, e.data); // registered but not confirmed yet: finish confirmation
    }
  });

  const checks = passwordChecks(password, again);
  const canRegister = name.trim() && phoneOk(phone) && emailOk(email) && checks.every((c) => c.ok);
  const doRegister = () => run(async () => {
    const r = await post<Codes>('/auth/register', { name: name.trim(), phone, email: email.trim(), password, city, consent: true });
    toVerify(phone, r);
  });

  const doVerify = () => run(async () => {
    await finish(await post('/auth/register/verify', { phone, phone_code: phoneCode, email_code: emailCode }));
  });

  const smsRequest = () => run(async () => {
    const r = await post<{ dev_code?: string }>('/auth/request', { phone });
    setDevSms(r.dev_code ?? null); setSmsCode(''); setResendIn(60);
  });


  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: 'center', marginBottom: 20 }}>
            <Logo size={96} />
            <Text style={[s.h1, { fontSize: 28, marginTop: 8 }]}>Лапка</Text>
            <Text style={[s.muted, { marginTop: 4 }]}>
              {{ login: 'Вход', register: 'Регистрация', verify: 'Подтверждение телефона и почты', sms: 'Вход по коду из SMS' }[mode]}
            </Text>
          </View>

          {mode === 'login' && (
            <>
              <Field label="Телефон или почта" value={login} onChangeText={setLogin} autoCapitalize="none" keyboardType="email-address" autoComplete="username" placeholder="+7 701 … или name@mail.kz" />
              <PasswordField label="Пароль" value={password} onChangeText={setPassword} />
              <Submit busy={busy} label="Войти" onPress={() => doLogin()} disabled={!login.trim() || !password} />
              <View style={{ gap: 14, marginTop: 18 }}>
                <TextLink onPress={() => setMode('register')}>Нет аккаунта? Зарегистрироваться</TextLink>
                <TextLink onPress={() => setMode('sms')}>Войти по коду из SMS</TextLink>
              </View>
              <View style={[s.card, { marginTop: 24, gap: 10 }]}>
                <Text style={s.h2}>Демо-аккаунты</Text>
                <Text style={s.muted}>Пароль: {DEMO_PASSWORD}</Text>
                <View style={[s.row, { gap: 8 }]}>
                  {DEMO.map((d) => (
                    <Pressable key={d.login} style={[s.btnGhost, { flex: 1, paddingHorizontal: 4 }]} onPress={() => doLogin(d.login, DEMO_PASSWORD)} disabled={busy}>
                      <Text style={s.btnGhostText}>{d.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </>
          )}

          {mode === 'register' && (
            <>
              <Field label="Имя" value={name} onChangeText={setName} autoComplete="name" />
              <Field label="Телефон" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
              {!phoneOk(phone) && phone.length > 2 && <Text style={{ color: C.bad, marginTop: 4 }}>Введите номер полностью</Text>}
              <Field label="Почта" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="name@mail.kz" />
              {!!email && !emailOk(email) && <Text style={{ color: C.bad, marginTop: 4 }}>Проверьте адрес почты</Text>}
              <PasswordField label="Пароль" value={password} onChangeText={setPassword} />
              <PasswordField label="Повторите пароль" value={again} onChangeText={setAgain} />
              <View style={{ marginTop: 8, gap: 4 }}>
                {checks.map((c) => (
                  <View key={c.text} style={s.row}>
                    <Ionicons name={c.ok ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={c.ok ? C.ok : C.muted} />
                    <Text style={[s.muted, c.ok && { color: C.ok }]}>{c.text}</Text>
                  </View>
                ))}
                <Text style={s.muted}>Не используйте в пароле номер телефона, почту и простые комбинации.</Text>
              </View>
              <Text style={s.label}>Город</Text>
              <CityPicker byName value={city} empty="Не указан" onChange={setCity} />
              <Submit busy={busy} label="Зарегистрироваться" onPress={doRegister} disabled={!canRegister} />
              <View style={{ marginTop: 18 }}><TextLink onPress={() => setMode('login')}>Уже есть аккаунт? Войти</TextLink></View>
            </>
          )}

          {mode === 'verify' && (
            <>
              <Text style={s.text}>Мы отправили два кода: в SMS на {phone} и на вашу почту.</Text>
              <Text style={[s.muted, { marginTop: 4 }]}>Никому не сообщайте эти коды.</Text>
              {(codes.dev_phone_code || codes.dev_email_code) && (
                <View style={[s.card, { marginTop: 12, borderColor: C.primary }]}>
                  <Text style={s.muted}>SMS и почта не подключены, коды для демо: SMS <Text style={{ fontWeight: '800', color: C.text }}>{codes.dev_phone_code}</Text>, почта <Text style={{ fontWeight: '800', color: C.text }}>{codes.dev_email_code}</Text></Text>
                </View>
              )}
              <Field label="Код из SMS" value={phoneCode} onChangeText={(v) => setPhoneCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" />
              <Field label="Код из письма" value={emailCode} onChangeText={(v) => setEmailCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" />
              <Submit busy={busy} label="Подтвердить" onPress={doVerify} disabled={phoneCode.length < 4 || emailCode.length < 4} />
              <View style={[s.row, { justifyContent: 'space-between', marginTop: 16 }]}>
                <TextLink onPress={() => setMode('login')}>Назад</TextLink>
                <Pressable disabled={resendIn > 0 || busy} onPress={() => run(async () => { setCodes(await post<Codes>('/auth/register/resend', { phone })); setResendIn(60); })}>
                  <Text style={{ color: resendIn > 0 ? C.muted : C.primary, fontWeight: '600' }}>{resendIn > 0 ? `Отправить снова через ${resendIn} с` : 'Отправить коды снова'}</Text>
                </Pressable>
              </View>
            </>
          )}

          {mode === 'sms' && (
            <>
              <Field label="Телефон" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
              <Pressable style={[s.btnGhost, { marginTop: 12, opacity: busy || resendIn > 0 || !phoneOk(phone) ? 0.5 : 1 }]} onPress={smsRequest} disabled={busy || resendIn > 0 || !phoneOk(phone)}>
                <Text style={s.btnGhostText}>{resendIn > 0 ? `Код отправлен (${resendIn} с)` : 'Получить код'}</Text>
              </Pressable>
              {devSms && <Text style={[s.muted, { marginTop: 8 }]}>SMS-шлюз не подключён, код для демо: <Text style={{ fontWeight: '800', color: C.text }}>{devSms}</Text></Text>}
              <Field label="Код из SMS" value={smsCode} onChangeText={(v) => setSmsCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" />
              <Submit busy={busy} label="Войти" onPress={() => run(async () => finish(await post('/auth/verify', { phone, code: smsCode })))} disabled={smsCode.length < 4} />
              <View style={{ marginTop: 18 }}><TextLink onPress={() => setMode('login')}>Войти по паролю</TextLink></View>
            </>
          )}

          <Link href="/privacy" style={[s.muted, { textAlign: 'center', marginTop: 24, textDecorationLine: 'underline' }]}>Политика конфиденциальности</Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
