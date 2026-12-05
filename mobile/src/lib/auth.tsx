import * as SecureStore from 'expo-secure-store';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { api, setToken, User } from './api';

// Token and consent live in SecureStore (Keychain / Android Keystore-encrypted storage), never in plain AsyncStorage.
// shortcut: the browser preview (`npx expo start --web`) has no SecureStore, so it keeps them in localStorage;
// it is a dev preview only (the PC site is web/), give it real storage if the Expo web build is ever published.
const store = Platform.OS === 'web' ? {
  getItemAsync: async (k: string) => localStorage.getItem(k),
  setItemAsync: async (k: string, v: string) => localStorage.setItem(k, v),
  deleteItemAsync: async (k: string) => localStorage.removeItem(k),
} : SecureStore;
const CONSENT_KEY = 'consent_v1';

type Auth = {
  user: User | null; ready: boolean; consented: boolean;
  acceptConsent: () => Promise<void>;
  /** «Принять политику» on the privacy screen ticks the policy box on the welcome screen. */
  policyAccepted: boolean;
  setPolicyAccepted: (v: boolean) => void;
  signIn: (r: { token: string; user: User }) => Promise<void>;
  signOut: () => Promise<void>;
  setUser: (u: User) => void;
};
const Ctx = createContext<Auth>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [consented, setConsented] = useState(false);
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    Promise.all([store.getItemAsync('token'), store.getItemAsync(CONSENT_KEY)]).then(async ([t, c]) => {
      setConsented(!!c);
      if (t) {
        setToken(t);
        // An expired or revoked session just sends the user back to login.
        await api<User>('/me').then(setUser, async () => { setToken(null); await store.deleteItemAsync('token'); });
      }
      setReady(true);
    });
  }, []);

  const acceptConsent = async () => {
    await store.setItemAsync(CONSENT_KEY, String(Date.now()));
    setConsented(true);
  };
  const signIn = async ({ token, user: u }: { token: string; user: User }) => {
    await store.setItemAsync('token', token);
    setToken(token);
    setUser(u);
  };
  const signOut = async () => {
    await api('/auth/logout', { body: {} }).catch(() => {}); // revoke on the server too
    await store.deleteItemAsync('token');
    setToken(null);
    setUser(null);
  };
  return <Ctx.Provider value={{ user, ready, consented, acceptConsent, policyAccepted, setPolicyAccepted, signIn, signOut, setUser }}>{children}</Ctx.Provider>;
}
