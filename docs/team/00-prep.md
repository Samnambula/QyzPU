# Шаг 0 — подготовка каркаса для параллельной работы (≈ 1 час, один Claude)

> Скопируйте всё ниже в Claude, открытый в корне репозитория. Выполняется **до** старта Аскара,
> Давида и Беки, коммитится в `main`. Функциональность не меняется — только раскладка кода.

---

Ты готовишь репозиторий «Лапка» (поиск потерянных животных: `server/` — Node 22+/Express 5/SQLite/CLIP,
`mobile/` — Expo SDK 58) к параллельной работе трёх разработчиков. Сейчас все маршруты API лежат в одном
`server/src/index.js`, а типы — в `mobile/src/lib/api.ts`; все трое должны были бы править эти файлы.
Твоя задача — разнести код по модулям-владельцам и заранее добавить поля из контракта, **не меняя
поведение**. Прочитай `docs/team/CONTRACT.md` целиком — раскладка и имена берутся оттуда.

## Сервер

1. `server/src/common.js` (новый) — перенеси из `index.js` без изменений: `HttpError`, `str`, `num`, `now`,
   `UPLOADS` (+ `mkdirSync`), `IMAGE_EXT`, `storage`, `isImage`, `upload`, `attachment`, `CATEGORIES`,
   `getAd`, `notify`, `openChat`. Экспортируй всё перечисленное.
2. `server/src/attrs.js` — перенеси сюда `validAttrs` из `index.js` (экспорт).
3. `server/src/routes/recognition.js` (новый) — `export const recognitionRouter = express.Router()` с
   `POST /analyze`; `export async function embeddingFor(ad)`.
4. `server/src/routes/matches.js` (новый) — `export const matchesRouter` с `POST /matches/:id` и
   `POST /smart-search`; экспорт `SEEKER`, `runMatching(ad)`, `matchesFor(adId, userId)` (второй параметр
   пока не используется — поведение как сейчас).
5. `server/src/routes/ads.js` (новый) — `export const adsRouter` со всеми `/ads` маршрутами, кроме
   `POST /ads/:id/chat` (он остаётся в `index.js` рядом с чатами); `adFields`; `export function deleteAd(ad)`.
   Везде, где было `matchesFor(ad.id)` — вызывай `matchesFor(ad.id, req.user.id)`. Где было
   `SEEKER.has(ad.category) ? matchesFor(...) : []` — оставь как есть.
6. `server/src/index.js` — остаются: создание `app`, middleware, `/uploads`, auth-маршруты, `auth`,
   лимитер, `/me`, админка (удаление объявления — через импортированный `deleteAd`), поддержка,
   уведомления, чаты, обработчик ошибок, запуск. После `app.use('/api', rateLimit…)` добавь
   `app.use('/api', recognitionRouter, adsRouter, matchesRouter);`. `export default app` и
   реэкспорт `runMatching` (тест импортирует его из `index.js`) сохрани. Порядок регистрации
   маршрутов должен остаться прежним по смыслу: обработчик ошибок — последним.
7. `server/src/db.js` — миграции по существующему образцу (`cols()` + `ALTER TABLE`):
   `ads.district TEXT`, `ads.source TEXT NOT NULL DEFAULT 'lapka'`, `ads.source_url TEXT`,
   `matches.signals TEXT`, `matches.decided_at INTEGER`. Имена колонок — константы в коде.
8. `server/test/match.test.js` — единственная правка: проверка «SQL is only built from constants» должна
   обходить и подпапки: `readdirSync(dir, { recursive: true })` и чтение по `new URL(f.replaceAll('\\', '/'), dir)`.
   Остальные проверки не трогать.
9. `seed.js` — замени свою копию `UPLOADS` на импорт из `common.js` (больше ничего).

Проверка: `cd server; npm test` — все тесты зелёные, как до рефакторинга.

## Мобильный клиент

1. `mobile/src/lib/api.ts` — расширь типы по разделам 2 и 5 контракта:
   `Attrs` + `age?: 'young' | 'adult'; breed?: string; marks?: string[]`;
   `Ad` + `district?: string | null; source?: string; source_url?: string | null`;
   новый `Signal`; `Match` + `ad_id: number; other_id: number; created_at: number; signals?: Signal[]; mine?: Ad; side?: 'seeker' | 'finder'`.
2. `mobile/src/components/AdMatches.tsx` (новый) — вынеси из `src/app/ad/[id].tsx` блок «Похожие найденные
   животные / Подходящие питомцы» вместе с функцией `decide` и её обработкой ошибок. Пропсы:
   `{ ad: Ad & { own: boolean; matches: Match[] }; onChanged: () => void }`. Условие показа
   (`ad.own && (lost || adopt_wish)`) перенеси внутрь компонента (без совпадений — `return null`): дальше,
   когда и что показывать, решает Давид, не трогая страницу. Состояние «занято» у компонента своё.
   В `ad/[id].tsx` на месте блока — `<AdMatches ad={ad} onChanged={load} />`. Внешний вид не меняется.
3. `mobile/src/app/matches.tsx` и `mobile/src/app/import.tsx` (новые) — заглушки: экран с текстом
   «Скоро здесь будут …». Зарегистрируй их в `src/app/_layout.tsx` внутри `Stack.Protected guard={!!user}`:
   `matches` — заголовок «Совпадения», `import` — «Добавить с другой площадки».

Проверка: `cd mobile; npx tsc --noEmit; npx expo lint` — без ошибок; приложение открывается в Expo Go,
страница объявления выглядит как раньше.

## Финал

- Не меняй поведение, тексты и стили. Не добавляй зависимостей.
- Коммит в `main`: `Split API into owner modules and add contract fields` (+ строка соавторства, если
  принята в команде). После этого команда создаёт свои ветки от этого коммита.
- Коротко отпиши: какие файлы созданы, что перенесено, результат тестов.
