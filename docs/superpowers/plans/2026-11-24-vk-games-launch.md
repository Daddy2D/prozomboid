# VK Games: запуск и реклама — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PROZOMB_ID запускается в каталоге VK Games с сохранением прогресса в VK Storage и четырьмя rewarded-офферами, собранными в стиле досье.

**Architecture:** Новый `VkPlatform` по образцу `YandexPlatform`; реклама вынесена в `PlatformAds` рядом с `Platform.services`; правила наград — чистый модуль `RewardedOffers`, который не знает про DOM. Симуляция получает только два метода (`revivePlayer`, `rerollOffers`), детерминизм сохраняется.

**Tech Stack:** TypeScript 5.7 (strict), Vite 6, Vitest 5, Canvas 2D, `@vkontakte/vk-bridge`, `@vkontakte/vk-miniapps-deploy`.

**Spec:** `docs/superpowers/specs/2026-11-24-vk-games-launch-design.md`

## Global Constraints

- `tsc --noEmit` зелёный; включены `noUnusedLocals` и `noUnusedParameters` — мёртвый код не оставлять.
- Симуляция детерминирована: случайность только через `src/core/math/Random.ts`; реклама живёт вне `src/game/` кроме двух методов `Simulation`.
- Версия сейва остаётся `2`; новые поля необязательные с дефолтами.
- Новые зависимости: `@vkontakte/vk-bridge` (dependencies) и `@vkontakte/vk-miniapps-deploy` (devDependencies). Больше никаких.
- Реклама только через VK Bridge; сторонних рекламных скриптов нет.
- Все новые строки UI — в `src/ui/i18n.ts` на RU, EN, TR.
- Секретов в репозитории нет; `app_id` публичен и коммитится, ключ деплоя — локально.
- Веб-сборка остаётся статикой с относительными путями; VK-архив без медиафайлов.
- Новые экраны (воскрешение, обучение, поддержка) используют только переменные `.ds-hud`; существующие экраны не перекрашиваются.
- Коммиты: `тип: что сделал` (`feat`, `fix`, `test`, `chore`, `docs`).

## Review Focus

- Бридж не поднялся (iframe, старый клиент, таймаут) — игра стартует в веб-режиме, без зависшего boot-экрана. Тест: Task 2.
- VK Storage молчит или отдаёт мусор — игра стартует на `localStorage`, сейв не теряется. Тест: Task 4.
- Реклама без фила (`result: false`) или исключение — награды нет, забег продолжается. Тест: Task 7.
- Двойной клик по кнопке награды — одна награда, не две. Тест: Task 7.
- Сейв длиннее одного ключа VK Storage — чанкование и сборка без потерь. Тест: Task 4.

---

## Файловая структура

- `src/core/platform/Ads.ts` — `PlatformAds`, `noopAds`.
- `src/core/platform/VkBridge.ts` — загрузка Bridge, параметры запуска, локаль.
- `src/core/platform/VkPlatform.ts` — адаптер площадки.
- `src/core/platform/VkAds.ts` — rewarded через VK Bridge.
- `src/core/platform/VkSaveStorage.ts` — чанкованный Storage поверх VK Storage.
- `src/core/platform/Platform.ts` — общий интерфейс, `kind: 'vk'`.
- `src/game/rewards/RewardedOffers.ts` — правила офферов и single-flight.
- `src/game/tutorial/Tutorial.ts` — шаги обучения.
- `src/core/audio/audioMode.ts` — режим аудио из окружения.
- `scripts/strip-vk-audio.mjs`, `scripts/check-vk-build.mjs`, `vk-hosting-config.json`.

---

### Task 0: Токены дизайн-системы для новых экранов

**Files:**
- Create: `src/ui/design-system.css`
- Modify: `src/main.ts`, `docs/design/README.md`, `.gitignore`
- Test: нет (CSS); проверка — сборка и грепы

**Interfaces:**
- Produces: класс `.ds-hud` с 56 переменными из `docs/design/tokens.css`, цвета и шрифты замаплены на палитру игры.

- [ ] **Step 1: Создай `src/ui/design-system.css`**

Один блок `.ds-hud { … }` (не `:root`), все 56 имён из `docs/design/tokens.css`. Маппинг цветов на игру: `--bg: #0b0e0d`, `--surface: #14170e`, `--fg: #e6ddc4`, `--fg-2: #c9c0a8`, `--muted: #9a9b8c`, `--border: #3a3a31`, `--accent: #f26a2e`, `--accent-on: #171913`, `--success: #7fa3a0`, `--warn: #d8a544`, `--danger: #b3261e`; шрифты — Montserrat / IBM Plex Sans / IBM Plex Mono. Отступы, шкала текста, радиусы, тени и тайминги — как в источнике.

- [ ] **Step 2: Подключи в `src/main.ts`**

`import './ui/design-system.css';` сразу после `import './style.css';`.

- [ ] **Step 3: Задокументируй маппинг**

В `docs/design/README.md` — раздел «Маппинг ProZomboid»: источник значений, список переопределённых переменных, правило «новые экраны — только `.ds-hud`».

- [ ] **Step 4: Проверь**

Run: `npm run build` — зелёный. Грепом убедись, что в `design-system.css` нет `:root` и сырых hex вне блока `.ds-hud`.

- [ ] **Step 5: Коммит**

```bash
git add src/ui/design-system.css src/main.ts docs/design/README.md
git commit -m "chore: токены дизайн-системы для новых экранов"
```

---

### Task 1: Рекламный интерфейс платформы

**Files:**
- Create: `src/core/platform/Ads.ts`
- Modify: `src/core/platform/Platform.ts`, `src/core/platform/WebPlatform.ts`, `src/core/platform/YandexPlatform.ts`, `src/core/platform/index.ts`
- Test: `src/core/platform/Ads.test.ts`

**Interfaces:**
- Consumes: ничего.
- Produces: `type RewardedResult = 'reward' | 'skipped' | 'error'`; `interface PlatformAds { readonly available: boolean; showRewarded(): Promise<RewardedResult> }`; `function noopAds(): PlatformAds`; поле `readonly ads: PlatformAds` в `Platform`.

- [ ] **Step 1: Напиши падающий тест**

```ts
import { describe, expect, it } from 'vitest';
import { noopAds } from '@/core/platform/Ads';

describe('noopAds', () => {
  it('недоступна и не выдаёт награду', async () => {
    const ads = noopAds();
    expect(ads.available).toBe(false);
    await expect(ads.showRewarded()).resolves.toBe('error');
  });
});
```

- [ ] **Step 2: Запусти и убедись, что падает**

Run: `npx vitest run src/core/platform/Ads.test.ts`
Expected: FAIL — модуль не найден.

- [ ] **Step 3: Реализуй `Ads.ts` и подключи поле**

`noopAds()` возвращает объект с `available: false` и `showRewarded: async () => 'error'`.
`WebPlatform` и `YandexPlatform` получают `readonly ads = noopAds();`. `PlatformKind` получает `'vk'`.

- [ ] **Step 4: Прогони тесты и типы**

Run: `npx vitest run src/core/platform/Ads.test.ts && npm run typecheck`
Expected: PASS, 0 ошибок.

- [ ] **Step 5: Коммит**

```bash
git add src/core/platform && git commit -m "feat: добавить рекламный интерфейс платформы"
```

---

### Task 2: VK Bridge, параметры запуска и VkPlatform

**Files:**
- Create: `src/core/platform/VkBridge.ts`, `src/core/platform/VkPlatform.ts`
- Modify: `src/core/platform/YandexPlatform.ts` (`createPlatform`), `src/core/platform/index.ts`
- Test: `src/core/platform/VkBridge.test.ts`

**Interfaces:**
- Consumes: `Platform`, `Locale`, `noopAds`, `noopPlatformServices`.
- Produces: `interface VkBridgeLike { send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> }`; `interface VkLaunch { appId: number; platform: string; language: string }`; `parseVkLaunch(search: string): VkLaunch | null`; `vkLocale(language: string): Locale`; `connectVkBridge(options?: { timeoutMs?: number; load?: () => Promise<{ default: VkBridgeLike }> }): Promise<VkBridgeLike | null>`; `class VkPlatform implements Platform` со `static create(bridge, launch, storage): Promise<VkPlatform>`.

- [ ] **Step 1: Тест на параметры и локаль**

```ts
expect(parseVkLaunch('?vk_app_id=520000&vk_platform=desktop_web&vk_language=en'))
  .toEqual({ appId: 520000, platform: 'desktop_web', language: 'en' });
expect(parseVkLaunch('?foo=1')).toBeNull();
expect(vkLocale('uk')).toBe('ru');
expect(vkLocale('be')).toBe('ru');
expect(vkLocale('kz')).toBe('ru');
expect(vkLocale('en')).toBe('en');
expect(vkLocale('pt')).toBe('en');
expect(vkLocale('')).toBe('ru');
```

И тест на загрузчик: `connectVkBridge({ load: async () => ({ default: fakeBridge }) })` возвращает бридж и вызывает `send('VKWebAppInit')`; `load`, который бросает ошибку, даёт `null`; зависший `load` при `timeoutMs: 10` даёт `null`.

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/core/platform/VkBridge.test.ts`
Expected: FAIL — нет модуля.

- [ ] **Step 3: Реализуй модули**

- `parseVkLaunch` читает `URLSearchParams`, требует непустой `vk_app_id` (NaN → `null`).
- `connectVkBridge` динамически импортирует `@vkontakte/vk-bridge` (в тестах — через `load`), затем `bridge.send('VKWebAppInit', {})`; общий дедлайн `timeoutMs ?? 3500`; любая ошибка или таймаут → `null`.
- `VkPlatform`: `kind = 'vk'`, `locale = vkLocale(launch.language)`, `storage` из аргумента, `services = noopPlatformServices()`, `ads = noopAds()` (заменится в Task 7), `ready/gameplayStart/gameplayStop` — пустые, `onPause/onResume` — `bridge.send('VKWebAppViewHide'|'VKWebAppViewRestore')`-подписки через `bridge`-события: используй `bridge.subscribe` если доступен; иначе сохраняй слушателей локально.
- `createPlatform`: сначала `parseVkLaunch(window.location.search)`, при наличии — `connectVkBridge()`, при успехе `VkPlatform.create(bridge, launch, window.localStorage)`; иначе прежняя цепочка Яндекс → веб.

- [ ] **Step 4: Тесты и типы**

Run: `npx vitest run src/core/platform && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add src/core/platform package.json package-lock.json
git commit -m "feat: подключить VK Bridge и адаптер VkPlatform"
```

---

### Task 3: Поля сейва и метка записи

**Files:**
- Modify: `src/core/save/SaveStore.ts`
- Test: `src/core/save/SaveStore.test.ts`

**Interfaces:**
- Consumes: `SaveData`.
- Produces: `SaveData.savedAt: number`, `SaveData.tutorialDone: boolean`, `SaveData.lastAdChevronDate: string`; `SaveStore.save` проставляет `savedAt = Date.now()`.

- [ ] **Step 1: Добавь тесты**

```ts
it('новый сейв содержит поля рекламы и обучения', () => {
  const save = store.load();
  expect(save.tutorialDone).toBe(false);
  expect(save.lastAdChevronDate).toBe('');
  expect(save.savedAt).toBe(0);
});

it('save проставляет свежую метку записи', () => {
  const next = store.save({ ...store.load(), gold: 5 });
  expect(next.savedAt).toBeGreaterThan(0);
  expect(store.load().gold).toBe(5);
});

it('старый сейв без новых полей нормализуется', () => {
  storage.setItem('prozomboid.save.v2', JSON.stringify({ version: 2, gold: 3 }));
  const save = store.load();
  expect(save.tutorialDone).toBe(false);
  expect(save.lastAdChevronDate).toBe('');
});
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/core/save/SaveStore.test.ts`
Expected: FAIL на новых полях.

- [ ] **Step 3: Реализуй**

Добавь поля в `SaveData`, `DEFAULT_SAVE` и в нормализацию; в `save()` собери `{ ...data, savedAt: Date.now() }` перед `JSON.stringify`.

- [ ] **Step 4: Прогони**

Run: `npx vitest run src/core/save && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add src/core/save && git commit -m "feat: добавить метку записи и поля рекламы в сейв"
```

---

### Task 4: VkSaveStorage

**Files:**
- Create: `src/core/platform/VkSaveStorage.ts`
- Modify: `src/core/platform/YandexPlatform.ts` (`createPlatform` строит storage), `src/core/platform/VkPlatform.ts` (без изменений, если принимает storage)
- Test: `src/core/platform/VkSaveStorage.test.ts`

**Interfaces:**
- Consumes: `VkBridgeLike`, `StorageLike`.
- Produces: `createVkSaveStorage(bridge: VkBridgeLike, options?: { timeoutMs?: number; debounceMs?: number; fallback?: StorageLike }): Promise<StorageLike>`; ключи `pz.save.meta` (`{ chunks: number }`) и `pz.save.0…n`.

- [ ] **Step 1: Тесты с фейковым бриджем**

Фейк хранит `Map<string,string>`, реализует `VKWebAppStorageGet` (`{ keys }` → `{ keys: [{ key, value }] }`), `VKWebAppStorageGetKeys`, `VKWebAppStorageSet`. Проверь:

```ts
it('длинный сейв чанкуется и собирается без потерь', async () => {
  const long = 'x'.repeat(9000);
  const storage = await createVkSaveStorage(fakeBridge, { fallback });
  storage.setItem('prozomboid.save.v2', long);
  await vi.advanceTimersByTimeAsync(600);
  expect([...fakeBridge.data.keys()].filter((k) => k.startsWith('pz.save.')).length)
    .toBeGreaterThan(1);
  const again = await createVkSaveStorage(fakeBridge, { fallback });
  expect(again.getItem('prozomboid.save.v2')).toBe(long);
});

it('выигрывает более свежий savedAt и зеркалится', async () => {
  // VK: savedAt 100, localStorage: savedAt 200
  const storage = await createVkSaveStorage(fakeBridge, { fallback });
  expect(JSON.parse(storage.getItem('prozomboid.save.v2') ?? '{}').savedAt).toBe(200);
});

it('таймаут загрузки отдаёт localStorage', async () => {
  const storage = await createVkSaveStorage(hangingBridge, { timeoutMs: 20, fallback });
  storage.setItem('a', 'b');
  expect(fallback.getItem('a')).toBe('b');
});

it('ошибка записи уходит в localStorage', async () => { /* set бросает, значение есть в fallback */ });
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/core/platform/VkSaveStorage.test.ts`
Expected: FAIL.

- [ ] **Step 3: Реализуй**

Загрузка: один `VKWebAppStorageGet` на все ключи, дедлайн `timeoutMs ?? 3500`; собранную строку и локальную сравнивай по `savedAt`, победитель зеркалится в проигравшее хранилище. Запись: чанки по 3900, `meta` пишется последней, дебаунс `debounceMs ?? 500`, ошибка — повтор и запись в `fallback`. Возвращай `StorageLike` из памяти.

- [ ] **Step 4: Прогони**

Run: `npx vitest run src/core/platform && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add src/core/platform && git commit -m "feat: сохранять прогресс в VK Storage с чанкованием"
```

---

### Task 5: Аудио в процедурном режиме

**Files:**
- Create: `src/core/audio/audioMode.ts`
- Modify: `src/core/audio/AudioManager.ts`
- Test: `src/core/audio/audioMode.test.ts`

**Interfaces:**
- Produces: `audioAssetMode(env: Record<string, string | undefined>): 'files' | 'procedural'`.

- [ ] **Step 1: Тест**

```ts
expect(audioAssetMode({ VITE_AUDIO_MODE: 'procedural' })).toBe('procedural');
expect(audioAssetMode({})).toBe('files');
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/core/audio/audioMode.test.ts`
Expected: FAIL.

- [ ] **Step 3: Реализуй**

`AudioManager` в конструкторе запоминает режим; в процедурном `loadBuffer` сразу отдаёт `null`, `startMusicTrack` при `null` вызывает `startMusic()`, `playStinger` при `null` играет короткий синтезированный аккорд (две-три ноты на `musicBus`, `win` — вверх, `lose` — вниз).

- [ ] **Step 4: Проверь**

Run: `npx vitest run src/core/audio && npm run typecheck`
Затем: `$env:VITE_AUDIO_MODE='procedural'; npm run dev` — в меню и в бою слышен эмбиент, на экране итогов есть стингер, в консоли нет 404 на `.ogg`.

- [ ] **Step 5: Коммит**

```bash
git add src/core/audio && git commit -m "feat: процедурная музыка и стингеры без .ogg"
```

---

### Task 6: Сборка и деплой VK

**Files:**
- Create: `scripts/strip-vk-audio.mjs`, `scripts/check-vk-build.mjs`, `vk-hosting-config.json`
- Modify: `package.json`, `docs/vk-games-plan.md`

**Interfaces:**
- Produces: `npm run build:vk`, `npm run deploy:vk`.

- [ ] **Step 1: Напиши проверку, которая падает на текущей сборке**

`check-vk-build.mjs` смотрит `dist/`: `index.html` в корне, нет `.ogg/.mp4/.webm`, нет `href="/` и `src="/`, размер каталога ≤ 300 МБ. Печатает причину и выходит с кодом 1.

Run: `npm run build && node scripts/check-vk-build.mjs`
Expected: FAIL — найден `sound_for_game/*.ogg`.

- [ ] **Step 2: Добавь стрип и скрипты**

`strip-vk-audio.mjs` удаляет `dist/sound_for_game`. В `package.json`:

```json
"build:vk": "npm run typecheck && vite build --mode production && node scripts/strip-vk-audio.mjs && node scripts/check-vk-build.mjs",
"deploy:vk": "npm run build:vk && vk-miniapps-deploy"
```

`vk-hosting-config.json`: `static_path: "dist"`, `app_id: 0` (заменить реальным), `endpoints`: `mobile`, `web`, `mvk` → `index.html`.

- [ ] **Step 3: Проверь**

Run: `npm run build:vk`
Expected: «Проверка VK-сборки пройдена», в `dist` нет каталога `sound_for_game`.

- [ ] **Step 4: Обнови документ**

В `docs/vk-games-plan.md` — раздел «Сборка и деплой»: команды, замена `app_id`, запуск `deploy:vk` вручную.

- [ ] **Step 5: Коммит**

```bash
git add scripts vk-hosting-config.json package.json docs
git commit -m "chore: сборка и деплой VK без медиафайлов"
```

---

### Task 7: VK-реклама и правила офферов

**Files:**
- Create: `src/core/platform/VkAds.ts`, `src/game/rewards/RewardedOffers.ts`
- Modify: `src/core/platform/VkPlatform.ts`
- Test: `src/core/platform/VkAds.test.ts`, `src/game/rewards/RewardedOffers.test.ts`

**Interfaces:**
- Produces: `createVkAds(bridge: VkBridgeLike): PlatformAds`; `type AdOffer = 'doubleGold' | 'reroll' | 'chevron' | 'revive'`; `interface AdLimits { earnedGold: number; goldDoubled: boolean; rerollUsed: boolean; adReviveUsed: boolean; secondWindReady: boolean; chevrons: number; lastChevronDate: string }`; `const CHEVRON_CAP = 6`; `class RewardedOffers { constructor(ads: PlatformAds); canOffer(offer: AdOffer, limits: AdLimits, today: string): boolean; claim(offer: AdOffer): Promise<boolean> }`.

- [ ] **Step 1: Тесты**

```ts
// VkAds
expect(await createVkAds(okBridge).showRewarded()).toBe('reward');   // send → { result: true }
expect(await createVkAds(falseBridge).showRewarded()).toBe('skipped'); // send → { result: false }
expect(await createVkAds(throwBridge).showRewarded()).toBe('error');
expect(createVkAds(okBridge).available).toBe(true);

// RewardedOffers: лимиты
expect(offers.canOffer('doubleGold', limits({ earnedGold: 0 }), '2026-11-24')).toBe(false);
expect(offers.canOffer('chevron', limits({ chevrons: 6 }), '2026-11-24')).toBe(false);
expect(offers.canOffer('chevron', limits({ lastChevronDate: '2026-11-24' }), '2026-11-24')).toBe(false);
expect(offers.canOffer('revive', limits({ secondWindReady: true }), '2026-11-24')).toBe(false);
expect(offers.canOffer('revive', limits({ adReviveUsed: true }), '2026-11-24')).toBe(false);

// без площадки офферов нет вовсе
expect(new RewardedOffers(noopAds()).canOffer('reroll', limits({}), '2026-11-24')).toBe(false);

// single-flight: второй claim до завершения первого награду не выдаёт
const p1 = offers.claim('doubleGold');
await expect(offers.claim('doubleGold')).resolves.toBe(false);
await expect(p1).resolves.toBe(true);
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/game/rewards src/core/platform/VkAds.test.ts`
Expected: FAIL.

- [ ] **Step 3: Реализуй**

`createVkAds`: `available: true`, вызов `bridge.send('VKWebAppShowNativeAds', { ad_format: 'reward' })`, маппинг результата, `catch → 'error'`.
`RewardedOffers.canOffer` — чистая проверка лимитов; первым делом `!ads.available → false`. `claim` — single-flight флаг, `ads.showRewarded()`, `true` только на `'reward'`.
В `VkPlatform` замени `noopAds()` на `createVkAds(bridge)`.

- [ ] **Step 4: Прогони**

Run: `npx vitest run src/game/rewards src/core/platform && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add src && git commit -m "feat: rewarded-реклама VK и правила офферов"
```

---

### Task 8: Воскрешение и реролл в симуляции

**Files:**
- Modify: `src/game/RunState.ts`, `src/game/Simulation.ts`
- Test: `src/game/Simulation.test.ts`

**Interfaces:**
- Produces: `RunState.adReviveUsed: boolean`, `RunState.rerollUsed: boolean` (сброс в новом забеге); `Simulation.revivePlayer(ratio = 0.5): void`; `Simulation.rerollOffers(): boolean`.

- [ ] **Step 1: Тесты**

```ts
it('возвращает игрока в бой с половиной HP после смерти', () => {
  simulation.startRun(/* те же аргументы, что в соседних тестах */);
  const health = world.get<Health>(run.player, Comp.Health)!;
  health.hp = 0;
  simulation.update(1 / 60);
  expect(simulation.phase).toBe('dead');
  simulation.revivePlayer();
  expect(simulation.phase).toBe('running');
  expect(health.hp).toBeCloseTo(health.maxHp * 0.5);
  expect(run.playerInvulnUntil).toBeGreaterThan(run.time);
});

it('реролл доступен один раз за забег', () => {
  // фаза levelup
  expect(simulation.rerollOffers()).toBe(true);
  expect(simulation.pendingOffers).toHaveLength(3);
  expect(simulation.rerollOffers()).toBe(false);
});
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/game/Simulation.test.ts`
Expected: FAIL — методов нет.

- [ ] **Step 3: Реализуй**

`revivePlayer` работает только в `phase === 'dead'`: HP `max(1, maxHp * ratio)`, `playerInvulnUntil = time + 2`, `hitFlash = 0.6`, `phase = 'running'`, событие `revive`.
`rerollOffers` работает в `phase === 'levelup'` и при `!run.rerollUsed`: `pendingOffers = rollLevelOffers()`, флаг, `true`.
Флаги инициализируются в `RunState` при старте забега.

- [ ] **Step 4: Прогони**

Run: `npx vitest run src/game && npm run typecheck`
Expected: PASS (все прежние тесты живы).

- [ ] **Step 5: Коммит**

```bash
git add src/game && git commit -m "feat: воскрешение за рекламу и реролл карточек в симуляции"
```

---

### Task 9: Экран воскрешения

**Files:**
- Modify: `src/ui/Ui.ts`, `src/ui/i18n.ts`, `src/app/Game.ts`, `src/style.css`

**Interfaces:**
- Consumes: `Simulation.revivePlayer`, `RewardedOffers`, `PlatformAds`.
- Produces: `UiCallbacks.onAdRevive(): void`, `UiCallbacks.onAdReviveSkip(): void`; `Ui.showReviveOffer(): void`; состояние `Game['reviveOffer']`.

- [ ] **Step 1: Добавь разметку и тексты**

Секция `<section class="screen screen--revive is-hidden" data-screen="revive">` в стиле досье: заголовок, пояснение «Один шанс за забег», кнопка «Смотреть рекламу → вернуться в бой», кнопка «Завершить забег». Ключи `revive.title`, `revive.text`, `revive.watch`, `revive.finish` в RU/EN/TR. Добавь экран в `screens` и в `hideOverlays`.

- [ ] **Step 2: Встрой в цикл Game**

При `simulation.phase === 'dead'`: если `offers.canOffer('revive', limits, today)` — `ui.showReviveOffer()`, `state = 'reviveOffer'`, пауза; иначе `finishRun()`.
`handleAdRevive`: `const ok = await offers.claim('revive')`; при успехе — `simulation.revivePlayer()`, `ui.showPlaying()`, `state = 'playing'`, музыка в бой; иначе — `finishRun()`.
`handleAdReviveSkip`: `finishRun()`.

- [ ] **Step 3: Проверь руками**

Run: `npm run dev` (или preview). Дойди до смерти. Ожидается: экран воскрешения, кнопка рекламы в вебе скрыта/недоступна (`available: false` → сразу итоги).

- [ ] **Step 4: Типы и тесты**

Run: `npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add src && git commit -m "feat: экран воскрешения за рекламу"
```

---

### Task 10: Офферы на экранах итогов, левелапа и классов

**Files:**
- Modify: `src/ui/Ui.ts`, `src/ui/i18n.ts`, `src/app/Game.ts`, `src/core/save/SaveStore.ts`, `src/style.css`
- Test: `src/core/save/SaveStore.test.ts`

**Interfaces:**
- Produces: `SaveStore.grantAdChevron(today: string): SaveData` (не выше `CHEVRON_CAP`, не чаще раза в день); `UiCallbacks.onAdDoubleGold()`, `onAdReroll()`, `onAdChevron()`; `showGameOver(summary, canDoubleGold: boolean)`, `showLevelUp(offers, level, variant, canReroll: boolean)`, `showClasses(save, canChevron: boolean)`.

- [ ] **Step 1: Тест на шеврон**

```ts
it('рекламный шеврон выдаётся раз в день и не выше потолка', () => {
  expect(store.grantAdChevron('2026-11-24').chevrons).toBe(1);
  expect(store.grantAdChevron('2026-11-24').chevrons).toBe(1);
  expect(store.grantAdChevron('2026-11-25').chevrons).toBe(2);
  storage.setItem('prozomboid.save.v2', JSON.stringify({ version: 2, chevrons: 6, lastAdChevronDate: '' }));
  expect(store.grantAdChevron('2026-11-26').chevrons).toBe(6);
});
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/core/save/SaveStore.test.ts`
Expected: FAIL.

- [ ] **Step 3: Реализуй `grantAdChevron`**

`grantAdChevron(today)` поднимает счётчик до потолка `6` и пишет `lastAdChevronDate`; повторный вызов в тот же день ничего не меняет.

- [ ] **Step 4: Добавь оффер «×2 золото»**

На экране итогов — кнопка `data-action="ad-double-gold"`, видимая при `earned > 0 && platform.ads.available`. `Game.finishRun` запоминает `earned`; обработчик `onAdDoubleGold` при успехе `claim('doubleGold')` вызывает `saveStore.addGold(earned, time, kills)` и обновляет итог.

- [ ] **Step 5: Добавь оффер «Переброс карточек»**

На экране левелапа — кнопка `data-action="ad-reroll"` при `canReroll`. Обработчик: `claim('reroll')` → `simulation.rerollOffers()` → повторный `ui.showLevelUp(...)`.

- [ ] **Step 6: Добавь оффер «+1 шеврон»**

На экране классов — кнопка `data-action="ad-chevron"`, скрытая при потолке и после выдачи сегодня. Обработчик: `claim('chevron')` → `saveStore.grantAdChevron(today)` → обновить экран.

- [ ] **Step 7: Прогони и проверь руками**

Run: `npx vitest run src/core/save && npm run typecheck && npm test`
В вебе кнопок рекламы быть не должно; в VK-сборке — проверить позже на площадке.

- [ ] **Step 8: Коммит**

```bash
git add src && git commit -m "feat: rewarded-офферы на экранах игры"
```

---

### Task 11: Обучение первого забега

**Files:**
- Create: `src/game/tutorial/Tutorial.ts`
- Modify: `src/app/Game.ts`, `src/ui/Ui.ts`, `src/ui/i18n.ts`, `src/style.css`
- Test: `src/game/tutorial/Tutorial.test.ts`

**Interfaces:**
- Produces: `type TutorialStep = 'move' | 'pickup' | 'levelup' | 'done'`; `type TutorialSignal = 'moved' | 'picked' | 'levelup'`; `nextTutorialStep(step: TutorialStep, signal: TutorialSignal): TutorialStep`.

- [ ] **Step 1: Тесты**

```ts
expect(nextTutorialStep('move', 'picked')).toBe('move');
expect(nextTutorialStep('move', 'moved')).toBe('pickup');
expect(nextTutorialStep('pickup', 'picked')).toBe('levelup');
expect(nextTutorialStep('levelup', 'levelup')).toBe('done');
```

- [ ] **Step 2: Убедись, что падает**

Run: `npx vitest run src/game/tutorial`
Expected: FAIL.

- [ ] **Step 3: Реализуй**

Чистая функция переходов. В `Game`: если `!save.tutorialDone` — держим шаг, показываем подсказку в `Ui` (плашка над HUD, кнопка «Пропустить»), двигаем по сигналам (ось ввода ≠ 0, подбор опыта, первый левелап). По `done` или «Пропустить» — `saveStore.setTutorialDone()` и скрыть. Тексты `tutorial.move|pickup|levelup` в трёх локалях.

- [ ] **Step 4: Прогони и проверь**

Run: `npx vitest run src/game/tutorial && npm run typecheck`
Руками: первый забег показывает три подсказки, второй — ни одной.

- [ ] **Step 5: Коммит**

```bash
git add src && git commit -m "feat: обучение первого забега"
```

---

### Task 12: Канал поддержки

**Files:**
- Modify: `src/app/config.ts`, `src/ui/Ui.ts`, `src/ui/i18n.ts`, `src/style.css`

**Interfaces:**
- Produces: `export const SUPPORT_EMAIL = 'support@example.com'`; блок поддержки в настройках.

- [ ] **Step 1: Добавь константу и разметку**

В конфиг — `SUPPORT_EMAIL` с комментарием «заменить до заявки в каталог». В настройки — блок «Поддержка»: адрес текстом, кнопка «Скопировать» (`navigator.clipboard.writeText`, при ошибке — тост «скопируйте вручную»), ссылка `mailto:`.

- [ ] **Step 2: Тексты**

`support.title`, `support.copy`, `support.copied` в RU/EN/TR.

- [ ] **Step 3: Проверь**

Run: `npm run dev` — настройки показывают адрес, копирование работает; `npm run typecheck`.

- [ ] **Step 4: Коммит**

```bash
git add src && git commit -m "feat: канал поддержки в настройках"
```

---

### Task 13: Промо и подготовка к модерации

**Files:**
- Create: `docs/vk/` (иконка, маленькая иконка, большой сниппет, скриншоты)
- Modify: `docs/vk-games-plan.md`, `README.md`

- [ ] **Step 1: Собери ассеты**

Сначала переиспользуй готовое: `docs/cover@2x.png`, `docs/screenshots/*`, обложки VK Play под точные размеры (626×352, 398×530, 1544×380) и русский набор скриншотов из истории репозитория. Размеры для VK Games взять из панели при заполнении. `generate_image` — только если для иконки или сниппета не хватает арта; референсом подавать `docs/cover@2x.png`, чтобы не выпасть из стиля. Результат — в `docs/vk/`.

- [ ] **Step 2: Заполни документ**

Чек-лист модерации из спеки, тексты описания RU/EN, порядок подачи заявки, что заменить (`app_id`, `SUPPORT_EMAIL`).

- [ ] **Step 3: Финальная проверка**

Run: `npm run typecheck && npm test && npm run build:vk`
Expected: всё зелёное, VK-архив без медиа.

- [ ] **Step 4: Коммит**

```bash
git add docs README.md && git commit -m "docs: промо-набор и чек-лист модерации VK"
```

---

## Self-Review

- **Спека покрыта задачами:** платформа (2), хранение (3, 4), аудио (5), сборка (6), реклама и офферы (1, 7, 9, 10), воскрешение (8), обучение (11), поддержка (12), промо/модерация (13).
- **Типы согласованы:** `PlatformAds`, `VkBridgeLike`, `AdLimits`, `TutorialSignal` используются одинаково во всех задачах.
- **Риски из Review Focus закреплены тестами:** Task 2 (бридж), Task 4 (storage, чанки), Task 7 (фил, двойной клик).
- **Осознанные пропуски:** UI-экраны и копирование в буфер покрыты ручной проверкой, а не юнит-тестами — Ui не тестируется в проекте.
