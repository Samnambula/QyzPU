# Контракт интеграции «Лапка» v1.4

Единый документ для Аскара, Давида, Беки и интегратора. Это источник правды: если промпт и контракт
расходятся — прав контракт. Менять контракт может только интегратор (или все трое по договорённости,
с записью в раздел «Изменения» внизу).

Предусловие: выполнен **Шаг 0** (`docs/team/00-prep.md`) — `server/src/index.js` разнесён на модули,
в БД и в `mobile/src/lib/api.ts` уже есть все поля из этого контракта.

---

## 1. Владельцы файлов

Пути от корня репозитория. «Новые» файлы владелец создаёт сам. Чужие файлы — только читать.

| Владелец | server/ | mobile/ |
|---|---|---|
| **Аскар** — распознавание и создание объявления | `src/ai.js`, `src/attrs.js`, `src/routes/recognition.js`, новый `test/recognition.test.js` | `src/app/new.tsx`, `src/components/AttrEditor.tsx`, `src/lib/ui.ts` (только `ATTR`, `attrsText` и новые подписи признаков), новые `src/components/Recognition*.tsx` |
| **Давид** — совпадения и объяснения | `src/match.js`, `src/routes/matches.js`, новый `test/matching.test.js` | `src/components/MatchCard.tsx`, `src/components/AdMatches.tsx`, `src/app/matches.tsx`, `src/app/smart-search.tsx`, `src/app/notifications.tsx`, `src/app/(tabs)/mine.tsx`, новые `src/components/Match*.tsx` |
| **Бека** — каталог, районы, внешние площадки | `src/routes/ads.js`, `src/search.js`, `src/seed.js`, новые `src/catalog.js`, `src/import.js`, `demo-external.json`, `test/catalog.test.js` | `src/app/(tabs)/index.tsx`, `src/app/(tabs)/map.tsx`, `src/app/ad/[id].tsx`, `src/app/import.tsx`, `src/components/AdCard.tsx`, `src/components/FilterSheet.tsx`, `src/components/MapView.tsx`, новые `src/lib/catalog.ts`, `src/components/Catalog*.tsx` |
| **Давид** — веб-версия (с 2-го круга) | — | `web/**` (раздаётся сервером из `index.js`) |
| **Заморожено** (только интегратор) | `src/index.js`, `src/common.js`, `src/db.js`, `src/security.js`, `test/match.test.js`, `package.json`, `package-lock.json`, `demo-photos/` | `src/lib/api.ts`, `src/lib/auth.tsx`, `src/lib/notify.ts`, `src/lib/flyer.ts`, `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/profile.tsx`, `login.tsx`, `welcome.tsx`, `privacy.tsx`, `support.tsx`, `admin.tsx`, `chat/[id].tsx`, `components/Logo.tsx`, `CreateFab.tsx`, `DateTimeField.tsx`, `app.json`, `package.json` |

Корневой `README.md` — заморожен. Каждый участник пишет отчёт в `docs/team/results/<askar|david|beka>.md`.

---

## 2. Данные

### 2.1. Признаки животного — `ads.attrs` (JSON), тип `Attrs`

Все поля необязательные. Значения — **только из списков ниже** (ключи английские, подписи русские).

| Поле | Значения | Статус |
|---|---|---|
| `species` | `cat` `dog` `bird` `rabbit` | есть |
| `colors` | массив из `black` `white` `gray` `ginger` `brown` `cream` `tricolor` `tabby` (до 4) | есть |
| `size` | `0` `0.5` `1` `1.5` `2` (маленький … крупный) | есть |
| `fur` | `short` `long` | есть |
| `age` | `young` (котёнок/щенок/птенец) · `adult` | **новое**, Аскар |
| `breed` | собаки: `husky` `shepherd` `labrador` `corgi` `spitz` `pug` `poodle` `dachshund` `yorkie` `alabai`; кошки: `british` `scottish` `siamese` `persian` `sphynx` `maine_coon`; любой вид: `mixed` (беспородный) | **новое**, Аскар |
| `marks` | массив из `collar` (ошейник) `harness` (шлейка) `tag` (жетон/адресник) `chip` (чип/клеймо) `heterochromia` (разные глаза) `white_chest` (белая грудка) `white_paws` (белые лапки) `spot` (заметное пятно) `short_tail` (короткий/купированный хвост) `limp` (хромает/травма) | **новое**, Аскар |

Производит признаки Аскар (`attrs.js`, `ai.js`), сохраняет через `validAttrs()` (Аскар), сравнивает Давид
(`match.js`), фильтрует каталог Бека. Давид и Бека не добавляют новых ключей — только Аскар, и только
через изменение этого раздела.

### 2.2. Объявление — таблица `ads`, тип `Ad`

Существующие поля не меняются. Новые колонки (добавлены на Шаге 0, `publicAd()` отдаёт их автоматически):

| Колонка | Тип | Смысл | Кто заполняет |
|---|---|---|---|
| `district` | `TEXT NULL` | ключ района Алматы: `alatau` `almaly` `auezov` `bostandyk` `zhetysu` `medeu` `nauryzbay` `turksib` | Бека (по координатам / адресу / явному выбору) |
| `source` | `TEXT NOT NULL DEFAULT 'lapka'` | площадка: `lapka` `olx` `telegram` `instagram` `whatsapp` `other` | Бека |
| `source_url` | `TEXT NULL` | ссылка на исходное объявление (только `http(s)://`, ≤ 500) | Бека |

**Правило внешних объявлений:** `source !== 'lapka'` значит «перенесено с другой площадки». У такого
объявления нет живого автора в приложении: чат с ним не открывается, связь — по `phone` или `source_url`.

### 2.3. Совпадение — таблица `matches`, тип `Match`

Строка хранит пару «ищущий → кандидат»: `ad_id` — объявление ищущей стороны (`lost` / `adopt_wish`),
`other_id` — найденное/отдаваемое (`found` / `rehome`). Новые колонки (Шаг 0): `signals TEXT NULL`
(JSON `Signal[]`), `decided_at INTEGER NULL`.

```ts
type Reason = { ok: boolean; text: string };                      // как сейчас
type Signal = {
  key: 'photo' | 'color' | 'size' | 'fur' | 'place' | 'time' | 'breed' | 'age' | 'marks';
  value: number;   // 0..1 — насколько совпал этот сигнал
  weight: number;  // вклад в итог (доли, сумма весов учтённых сигналов не обязана быть 1)
  ok: boolean;     // сигнал говорит в пользу пары; обычно value >= 0.5 (v1.3: нейтральное фото — value 0.5, ok false)
  text: string;    // объяснение по-русски: «окрас совпадает: рыжий»
};
type Match = {
  id: number; ad_id: number; other_id: number; score: number;       // score 0..1
  status: 'new' | 'confirmed' | 'rejected'; created_at: number;  // v1.2: решение СМОТРЯЩЕЙ стороны
  other_status?: 'new' | 'confirmed' | 'rejected';                 // v1.2: решение другой стороны
  reasons: Reason[];      // обязательно, для обратной совместимости
  signals?: Signal[];     // Давид
  other: Ad;              // объявление ДРУГОЙ стороны относительно того, кто смотрит
  mine?: Ad;              // своё объявление (в общем списке совпадений)
  side?: 'seeker' | 'finder'; // роль смотрящего в этой паре
};
```

---

## 3. Серверные модули — что экспортируют (сигнатуры не ломать)

| Файл (владелец) | Экспорт | Кто вызывает |
|---|---|---|
| `common.js` (заморожен) | `HttpError`, `str(v,max,name,required)`, `num(v)`, `now()`, `UPLOADS`, `upload` (multer, только картинки), `attachment`, `isImage(file)`, `CATEGORIES`, `getAd(id)`, `notify(userId, text, {ad_id, match_id, chat_id, support_id})`, `openChat(ad, userId)` | все |
| `attrs.js` (Аскар) | `extractFromText(text): Attrs`, `mergeAttrs(fromText, fromImage): Attrs`, `validAttrs(a): Attrs`, `describeEn(attrs): string`, `words(text)`, `stem(w)`, `RU` | Бека (`routes/ads.js`, `import.js`, `search.js`, `seed.js`), Давид (`match.js`, `routes/matches.js`) |
| `ai.js` (Аскар) | `cosine(a,b)`, `imageEmbedding(path)`, `textEmbeddings(texts)`, `analyzeImage(path): Promise<{embedding, attrs, confidence} \| null>`, `warmup()` | Давид, Бека (`seed.js`) |
| `routes/recognition.js` (Аскар) | `recognitionRouter`, `embeddingFor(ad): Promise<number[] \| null>` | `index.js`, Бека, Давид |
| `match.js` (Давид) | `COUNTERPART`, `NOTIFY_THRESHOLD`, `haversineKm(a,b)`, `compare(a,b): {score, reasons, signals} \| null`, `rank(ad, candidates, min)` | Бека (`haversineKm`) |
| `routes/matches.js` (Давид) | `matchesRouter`, `runMatching(ad)`, `matchesFor(adId, userId): Match[]`, `SEEKER` | Бека (`routes/ads.js`, `seed.js`), `index.js` |
| `search.js` (Бека) | `searchScore(query, ad)` | Бека |
| `routes/ads.js` (Бека) | `adsRouter`, `deleteAd(ad)` | `index.js` (админка) |
| `seed.js` (Бека) | `seedDemo(runMatching)`, `DEMO_PASSWORD` | `index.js`, тесты |

Новые эндпоинты каждый добавляет **в свой роутер** — `index.js` их уже подключает
(`app.use('/api', recognitionRouter, adsRouter, matchesRouter)` после проверки токена).

---

## 4. HTTP API

Общее: всё под `/api`, авторизация `Authorization: Bearer <token>`, JSON, ошибка — HTTP-статус +
`{ "error": "текст по-русски" }`. Валидация входа — `str()`/`num()` из `common.js`. SQL — только с `?`.

### 4.1. Не меняются (заморожены)
`/api/auth/*`, `/api/me`, `/api/admin/*`, `/api/support`, `/api/notifications`, `/api/notifications/read`,
`/api/chats`, `/api/chats/:id/messages`, `POST /api/ads/:id/chat`.

### 4.2. Аскар
`POST /api/analyze` — multipart: `photo` (необязательно), `text` (≤ 3000). Ответ (старые поля сохраняются):
```json
{
  "photo": "a1b2….jpg",
  "attrs":    { "species": "dog", "colors": ["ginger"], "fur": "short", "age": "adult", "marks": ["collar"] },
  "fromText": { "colors": ["ginger"], "marks": ["collar"] },
  "fromImage":{ "species": "dog", "colors": ["ginger"], "fur": "short", "age": "adult" },
  "confidence": { "species": 0.94, "colors": 0.61, "fur": 0.72, "age": 0.80, "breed": 0.35 },
  "sources":  { "species": "photo", "colors": "both", "fur": "photo", "age": "photo", "marks": "text" },
  "title_suggestion": "Пропала рыжая собака с ошейником"
}
```
`confidence` — только для признаков с фото (0..1); `sources[k]` ∈ `photo` | `text` | `both`.
`title_suggestion` — может быть `null`; учитывает `category` из multipart, если передана.

### 4.3. Давид
| Метод | Путь | Ответ |
|---|---|---|
| `GET` | `/api/matches?status=new\|confirmed\|rejected\|all` (по умолчанию `new`+`confirmed`) | `Match[]` с `mine`, `other`, `side` — все пары, где участвует любое объявление пользователя (обе стороны) |
| `GET` | `/api/ads/:id/matches` | `Match[]` для своего объявления (и `lost`, и `found`, и `adopt_wish`, и `rehome`); чужое — `404` |
| `GET` | `/api/ads/:id/similar` | `{ "results": [{ "ad": Ad, "score", "reasons", "signals" }] }` — до 10 похожих объявлений противоположной категории для **любого** активного объявления, без записи в БД |
| `POST` | `/api/matches/:id` `{ "status": "confirmed"\|"rejected"\|"new" }` | `{ "ok": true, "chat_id"?: number, "contact"?: { "phone", "source", "source_url" } }`. Решать может владелец любой стороны пары. `contact` — вместо чата, если другая сторона внешняя |
| `POST` | `/api/smart-search` | как сейчас: `{ attrs, results: [{ ad, score, reasons, signals }] }` |

`GET /api/ads/:id` и ответы `POST/PUT /api/ads` продолжают содержать `matches: Match[]` — Бека берёт
их из `matchesFor(ad.id, req.user.id)` (для чужого объявления — `[]`).

### 4.4. Бека
| Метод | Путь | Что меняется |
|---|---|---|
| `GET` | `/api/ads` | новые фильтры `district=<ключ>`, `source=<ключ>` или `source=external` (всё, кроме `lapka`); старые параметры работают как раньше |
| `POST`/`PUT` | `/api/ads` | принимает `source`, `source_url`, `district` (необязательно; иначе сервер вычисляет по `lat/lng`, затем по тексту адреса) |
| `POST` | `/api/ads` с `source != 'lapka'` | v1.3: если пост уже в каталоге — `409 { "error": "Это объявление уже есть в каталоге", "duplicate_of": { id, title } }`; `"force": true` в теле — сохранить всё равно (`201`) |
| `POST` | `/api/import/parse` `{ "text", "source"?, "source_url"? }` | `{ "draft": { category, title, description, phone, lost_at, district, address, attrs, source, source_url }, "duplicate_of": { id, title } \| null }` — разбор текста чужого объявления, **без сохранения**. Сохранение — обычным `POST /api/ads` |

Дубликат (v1.3) — активное объявление с той же ссылкой на пост (без `utm_*`, `#…`, завершающего `/`, схемы; хост
без учёта регистра) или, если ссылки нет, с тем же описанием за 30 дней (нижний регистр, без хэштегов, эмодзи,
пробелов и знаков). Закрытые объявления дубликатами не считаются; `PUT` и объявления Лапки не проверяются.

Подписи районов и площадок клиент держит у себя (`mobile/src/lib/catalog.ts`), как сейчас `ATTR` зеркалит `RU`.

---

## 5. Мобильный клиент — общие типы и компоненты

`mobile/src/lib/api.ts` (заморожен) после Шага 0 содержит: `Category`, `Attrs` (с `age`, `breed`, `marks`),
`Ad` (с `district`, `source`, `source_url`), `Reason`, `Signal`, `Match` (с `signals`, `mine`, `side`),
`User`, `Notification`, функции `api()`, `photoForm()`, `photoUrl()`. Свои типы (например, ответ `/analyze`
или черновик импорта) владелец объявляет у себя в файле.

Пропсы компонентов, которые использует чужой код (менять можно, ломать нельзя — новые пропсы только необязательные):

| Компонент (владелец) | Пропсы | Кто использует |
|---|---|---|
| `AdCard`, `CategoryBadge`, `Photo` (Бека) | `{ ad: Ad; right?: ReactNode }`, `{ category }`, `{ photo; size }` | Давид (`MatchCard`, `mine.tsx`) |
| `AttrEditor`, `Chips` (Аскар) | `{ value: Attrs; onChange(a) }`, `{ options; value; onChange }` | Бека (`import.tsx`, `FilterSheet`, `map.tsx`), Давид (`smart-search.tsx`) |
| `MatchCard` (Давид) | `{ ad; score; reasons; signals?; onReject?; onAccept?; acceptLabel?; rejectLabel? }` | только Давид |
| `AdMatches` (Давид) | `{ ad: Ad & { own: boolean; matches: Match[] }; onChanged: () => void }` — сам решает, что показать: совпадения владельцу или «Похожие объявления» гостю | Бека (`ad/[id].tsx`) |
| `MapView` (Бека) | как сейчас | Аскар (`new.tsx`) |
| `ui.ts` → `ATTR`, `attrsText` (Аскар) | `ATTR.<поле>[ключ] → подпись`; `attrsText(attrs)` → строка | все |

Маршруты, зарегистрированные на Шаге 0 в `_layout.tsx`: `/matches` («Совпадения», Давид),
`/import` («Добавить с другой площадки», Бека). Новые экраны сверх этих не заводить — нужен экран,
делайте вкладку/секцию внутри своего.

---

## 6. Правила работы

1. Ветки: `feature/askar-recognition`, `feature/david-matching`, `feature/beka-catalog` от коммита Шага 0.
   Коммиты маленькие, сообщения по-английски, в повелительном наклонении.
2. Новых npm-зависимостей не добавлять (ни на сервер, ни в mobile). Mobile работает в **Expo Go** — никаких
   нативных модулей вне SDK 58.
3. Перед сдачей: `cd server; npm test` — зелёный (включая старый `test/match.test.js`);
   `cd mobile; npx tsc --noEmit; npx expo lint` — без ошибок.
4. Обратная совместимость: старые поля ответов API не удалять и не переименовывать.
5. Нужна новая колонка в БД, которой нет в контракте — миграция в своём модуле по образцу `db.js`
   (`PRAGMA table_info` + `ALTER TABLE … ADD COLUMN`), и запись об этом в отчёте.
6. Комментарии — только «почему», по-английски, как в существующем коде. Тексты интерфейса — по-русски.
7. Отчёт `docs/team/results/<имя>.md`: что сделано; изменённые/новые файлы; эндпоинты и экспорт;
   отклонения от контракта (если были — почему); как проверить руками; известные ограничения.

## Изменения контракта
- **v1.1 (интеграция первого круга):**
  - `POST /api/matches/:id` — решать может владелец любой стороны пары, поэтому `test/match.test.js:91`
    (нашедший отклоняет) ждёт `200`, а не `404` (§4.3 так и было, тест отставал).
  - `runMatching`: объявления одного пользователя не сравниваются, только если обе стороны `source = 'lapka'`
    (человек может перенести чужой пост и сравнить его со своим объявлением).
  - Модель CLIP кешируется в `server/.models/` (~580 МБ), папка в `server/.gitignore`.
  - `index.js` раздаёт статику `web/` (веб-версия для ПК, владелец — Давид, §1).
  - Новые экспорты сверх §3: `BREEDS` (`attrs.js`), `titleSuggestion` (`routes/recognition.js`),
    `fillDistricts(db)` (`catalog.js`), `parseExternal` (`import.js`); mobile — `BREEDS_BY_SPECIES` (`ui.ts`),
    `RecognitionHints` (`AttrEditor.tsx`), `SourceBadge` (`AdCard.tsx`), `MatchDecision.tsx`.
- **v1.2 (интеграция второго круга):**
  - **Решение по паре у каждой стороны** (Давид): колонки `matches.seeker_status`, `matches.finder_status`
    (`TEXT NOT NULL DEFAULT 'new'`, миграция `migrateMatchSides` в `routes/matches.js`, старые строки
    заполняются из `status`). В ответах `Match.status` — решение смотрящей стороны, `Match.other_status` —
    другой (§2.3; в `mobile/src/lib/api.ts` добавлено). Колонка `matches.status` — итог пары: `confirmed`,
    если подтвердил хоть кто-то; `rejected`, если отклонили обе; иначе `new`.
  - Пары «без ответа», которые пересчитываются при правке объявления и в `seedDemo`, — это
    `seeker_status = 'new' AND finder_status = 'new'` (раньше `status = 'new'`, что забывало одностороннее «Не он»).
  - Подтверждение пары, где обе стороны — объявления вызывающего, отвечает `{ ok, contact }` без чата.
  - **Районы по границам** (Бека): `server/almaty-districts.json` — полигоны 8 районов из OpenStreetMap
    (ODbL, источник и дата в файле); `districtOf` — точка в полигоне, щели между упрощёнными границами
    ≤ 100 м, вне районов — `null`. Центры районов удалены.
  - Новые экспорты: `DEMO` (`seed.js`), `migrateMatchSides(db)` (`routes/matches.js`); пропсы —
    `MatchCard.note?`; `web/js/import.js` (Давид).
- **v1.3 (интеграция третьего круга):**
  - **Дубликаты при переносе** (Бека): `duplicate_of` в ответе `/api/import/parse`, `409` и `force` в
    `POST /api/ads` (§4.4). Mobile `import.tsx` и веб `web/js/import.js` показывают плашку «Этот пост уже
    перенесли» с «Открыть» и «Это другое животное — сохранить».
  - **Фото только у одной стороны** (Давид): сигнал `photo` = 0.5, `ok: false`, текст «у одного объявления нет
    фото — сравнить по фото нельзя». Нет фото у обеих сторон — сигнал пропускается, как раньше. Поэтому
    `Signal.ok` — «довод в пользу пары», а не строго `value >= 0.5` (§2.3).
  - **Пересчёт пар при старте сервера** (интегратор, `index.js`): `runMatching` для всех активных `lost` /
    `adopt_wish`, чтобы новые правила оценки доходили до уже сохранённых пар. Решения сторон не меняются,
    новых уведомлений по старым парам нет. Признаки старых объявлений не пересчитываются.
  - **Распознавание** (Аскар): отрицания примет («без ошейника», «ошейника нет», «не чипирован»), «нет/без
    хвоста» → `short_tail`, вид из оборота с предлогом, если другого животного в тексте нет, размер из
    сравнения с другим животным не ставится. Ключи признаков и сигнатуры не менялись.
  - **Веб-режим Expo** (`npx expo start --web`): `app.json` → `"web": { "output": "single" }`; в браузере
    токен и согласие хранятся в `localStorage` (`auth.tsx`), на телефоне — по-прежнему `SecureStore`. Карта
    (`react-native-webview`) и окна `Alert` в браузере не работают — это только просмотр экранов без телефона.
  - Удалён тип `SidedMatch` (`MatchDecision.tsx`): `Match.other_status` из v1.2.
- **v1.4 (ветка Давида `feature/web-cookies`, вне круга):**
  - **Город** (`ads.city`, ключ `CITIES` из `catalog.js`, 90 городов РК; веб и mobile держат копию списка, тест
    сверяет). `POST`/`PUT /api/ads` принимают `city`; без него — город района, иначе прежний, иначе `almaty`
    (колонка добавляется в старые базы со значением `almaty`). Районы — только у Алматы. `GET /api/ads?city=<ключ>`.
    Черновик `/api/import/parse` — всегда `city: 'almaty'`, человек меняет сам: город **не угадывается по тексту**
    («мкр Аксай», «ул. Конаева», «мкр Каратау» — это Алматы, а не города Аксай, Конаев, Каратау).
    Без точки на карте и с разными городами сигнал `place` = 0, «разные города: …».
  - **Гости** (без входа) читают `GET /api/ads`, `/api/ads/:id`, `/api/ads/:id/similar`; в ответах `phone: null`
    (`adFor(user)` в `db.js`), остальное API — `401`. Лимит запросов гостей — по IP.
  - **Веб — сессия в cookie** `lapka_session` (`HttpOnly; SameSite=Lax; Path=/api`, `Secure` по HTTPS), ставится при
    входе, снимается при выходе; токен из `localStorage` старой версии отзывается. Mobile по-прежнему шлёт `Bearer`.
