# PROZOMB_ID — инструкции для агента

Браузерный survivor-like (в духе Vampire Survivors): TypeScript, Vite, Canvas 2D, ECS, статический билд без сервера.

## Команды

```powershell
npm install
npm run dev          # vite dev-сервер
npm run build        # tsc --noEmit && vite build → dist/
npm run preview      # локальный просмотр сборки
npm run typecheck    # tsc --noEmit
npm test             # vitest run, 20 файлов тестов
npm run build:yandex # сборка + scripts/check-yandex-build.mjs
```

Перед коммитом: `npm run typecheck` и `npm test`. Перед релизом: `npm run build`.

## Где что лежит

```
src/app/        сборка приложения, Game.ts
src/core/       ECS, игровой цикл, ввод, математика, события, сохранения, аудио, storage
src/core/platform/  Platform.ts, WebPlatform.ts, YandexPlatform.ts — сюда добавлять VK и другие площадки
src/game/       симуляция, RunState, EntityFactory, content/, systems/, city/
src/render/     Canvas 2D: Renderer, CityRenderer, Effects, Camera
src/ui/         Ui.ts, i18n.ts (RU / EN / TR)
src/dev/        DevMenu — только dev-режим
```

Документы: `ARCHITECTURE.md` (главный, читать перед крупными изменениями), `BALANCE.md`, `AUDIO_TZ.md`, `YANDEX_GAMES.md` (требования площадки и бэклог), `DESIGN_PROPOSALS.md`, `README.md`.

## Правила

- TypeScript strict, включены `noUnusedLocals` и `noUnusedParameters`: мёртвый код не оставлять, сборка обязана проходить без ошибок.
- Симуляция детерминирована: случайность только через `src/core/math/Random.ts` с сидом. `Math.random` допустим в аудио и визуальных эффектах, в игровой логике — нет.
- Контент задаётся данными: оружие, враги, апгрейды, задачи — в `src/game/content/`, не хардкодить в системах.
- Баланс не менять без явной просьбы. Правка цифр — отдельным коммитом с пояснением, что и зачем.
- `public/sound_for_game/` не трогать без разрешения: это ассеты с внешней лицензией.
- `window.__game` — только dev-хук, в прод-сборку не попадает.
- Новые зависимости — только с обоснованием и после согласования.
- Крупная фича: сначала план, потом ветка, потом код. Мелкая правка — сразу, без церемоний.
- Коммиты: `тип: что сделал` (`feat`, `fix`, `docs`, `chore`, `test`, `refactor`). В конце сессии — `git push`.
- Не коммитить `dist/`, `node_modules/`, архивы, `.env`.

## Публикация

- Текущая цель: itch.io (сначала Unlisted, потом Public), затем Яндекс Игры и VK Play.
- Требования Яндекса и список недоделок — в `YANDEX_GAMES.md`.
- План по VK Games (ВКонтакте и ОК, реклама разрешена) — в `docs/vk-games-plan.md`.
- VK Play: карточка создана (проект 52072), браузерные игры без рекламной монетизации.
- Веб-сборка — статика из `dist/`, только относительные пути, никаких абсолютных.

## Дизайн интерфейса

- Оформление берётся из `docs/design/` (пакет из библиотеки `E:\Daddy2D_Projects\tools\open-design-assets`), а не выдумывается заново.
- Перед работой над UI прочитать `docs/design/README.md` и `docs/design/DESIGN.md`.
- Цвета, радиусы, тени, отступы и типографика — только через `var(--*)` из `docs/design/tokens.css`. Сырые hex вне `:root` не писать.
- Один экран — один пакет токенов, не смешивать два стиля.