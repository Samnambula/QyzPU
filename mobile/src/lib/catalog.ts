import type { Ionicons } from '@expo/vector-icons';
import type { Ad } from './api';

// Keys must mirror server/src/catalog.js (docs/team/CONTRACT.md §2.2).
export const DISTRICT: Record<string, { name: string; short: string }> = {
  alatau: { name: 'Алатауский район', short: 'Алатауский' },
  almaly: { name: 'Алмалинский район', short: 'Алмалинский' },
  auezov: { name: 'Ауэзовский район', short: 'Ауэзовский' },
  bostandyk: { name: 'Бостандыкский район', short: 'Бостандыкский' },
  zhetysu: { name: 'Жетысуский район', short: 'Жетысуский' },
  medeu: { name: 'Медеуский район', short: 'Медеуский' },
  nauryzbay: { name: 'Наурызбайский район', short: 'Наурызбайский' },
  turksib: { name: 'Турксибский район', short: 'Турксибский' },
};

type Icon = keyof typeof Ionicons.glyphMap;
export const SOURCE: Record<string, { name: string; short: string; color: string; icon: Icon }> = {
  lapka: { name: 'Лапка', short: 'Лапка', color: '#E8590C', icon: 'paw' },
  olx: { name: 'OLX', short: 'OLX', color: '#002F34', icon: 'pricetag' },
  telegram: { name: 'Telegram', short: 'Telegram', color: '#229ED9', icon: 'paper-plane' },
  instagram: { name: 'Instagram', short: 'Instagram', color: '#C13584', icon: 'logo-instagram' },
  whatsapp: { name: 'WhatsApp', short: 'WhatsApp', color: '#25D366', icon: 'logo-whatsapp' },
  other: { name: 'другой площадки', short: 'Другая площадка', color: '#6E6A63', icon: 'link' },
};

export const isExternal = (ad: Pick<Ad, 'source'>) => !!ad.source && ad.source !== 'lapka';
export const districtShort = Object.fromEntries(Object.entries(DISTRICT).map(([k, v]) => [k, v.short]));
