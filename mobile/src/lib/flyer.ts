import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Ad, photoUrl } from './api';
import { formatDateTime } from '@/components/DateTimeField';
import { attrsText, money } from './ui';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// iOS printing can't load remote/local image URLs, so the photo is inlined as a data URI.
async function dataUri(url: string) {
  const blob = await (await fetch(url)).blob();
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
}

const HEAD: Record<Ad['category'], [string, string]> = {
  lost: ['ПОТЕРЯЛСЯ ПИТОМЕЦ', '#C92A2A'],
  found: ['НАЙДЕН ПИТОМЕЦ', '#2B8A3E'],
  rehome: ['ИЩЕТ ДОМ', '#1971C2'],
  adopt_wish: ['ХОЧУ ПРИЮТИТЬ', '#9C36B5'],
};

/** A4 flyer with photo, details and tear-off phone strips; opens the share sheet with the PDF. */
export async function shareFlyer(ad: Ad) {
  const photo = ad.photo ? await dataUri(photoUrl(ad.photo)!).catch(() => null) : null;
  const [head, color] = HEAD[ad.category];
  const facts = [attrsText(ad.attrs), ad.lost_at && `${ad.category === 'lost' ? 'Потерялся' : 'Найден'}: ${formatDateTime(new Date(ad.lost_at))}`, ad.address && `Место: ${ad.address}`]
    .filter(Boolean).map((f) => `<li>${esc(String(f))}</li>`).join('');
  const strips = Array.from({ length: 8 }, () => `<div class="strip">${esc(ad.phone)}</div>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @page { size: A4; margin: 12mm; }
    body { font-family: -apple-system, Roboto, Arial, sans-serif; margin: 0; color: #111; }
    .head { background: ${color}; color: #fff; text-align: center; font-size: 44px; font-weight: 900; padding: 14px; letter-spacing: 1px; }
    .photo { display: block; margin: 16px auto; max-width: 100%; max-height: 330px; border-radius: 8px; }
    h1 { text-align: center; font-size: 28px; margin: 10px 0; }
    ul { font-size: 18px; line-height: 1.5; }
    .desc { font-size: 17px; white-space: pre-wrap; }
    .reward { text-align: center; font-size: 30px; font-weight: 900; color: ${color}; margin: 12px 0; }
    .phone { text-align: center; font-size: 36px; font-weight: 900; margin: 12px 0; }
    .strips { display: flex; border-top: 2px dashed #555; margin-top: 18px; }
    .strip { flex: 1; writing-mode: vertical-rl; transform: rotate(180deg); text-align: center; font-size: 15px; font-weight: 700; padding: 8px 0; height: 150px; border-left: 1px dashed #555; }
  </style></head><body>
    <div class="head">${head}</div>
    ${photo ? `<img class="photo" src="${photo}"/>` : ''}
    <h1>${esc(ad.title)}</h1>
    <ul>${facts}</ul>
    ${ad.description ? `<div class="desc">${esc(ad.description)}</div>` : ''}
    ${ad.reward ? `<div class="reward">ВОЗНАГРАЖДЕНИЕ ${money(ad.reward)}</div>` : ''}
    <div class="phone">☎ ${esc(ad.phone)}</div>
    <div class="strips">${strips}</div>
  </body></html>`;
  // expo-print saves into a folder expo-sharing may not read (e.g. in Expo Go), so re-save the PDF into the app cache.
  const { base64 } = await Print.printToFileAsync({ html, width: 595, height: 842, base64: true });
  const pdf = new File(Paths.cache, `listovka-${ad.id}.pdf`);
  await pdf.write(base64!, { encoding: 'base64' });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(pdf.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Листовка' });
  else await Print.printAsync({ uri: pdf.uri });
}
