# Спрайты персонажей

Исходники — Aseprite в `art/aseprite/`, экспорт — в `public/sprites/`.
Рисовались через Aseprite MCP (16×16, два кадра ходьбы, тег `walk`).

| Спрайт | Файл | Кадры | Куда рисуется |
|---|---|---|---|
| Игрок | `player.aseprite` | 2 | вместо круга в `drawPlayer` |
| Зомби | `zombie.aseprite` | 2 | вместо круга в `paintEnemyBody`, цвет под тип врага |
| Босс | `boss.aseprite` | 2 | вместо круга в `drawBoss`, тело и глаза под палитру босса |
| Тайлы города | `tiles.aseprite` | 4 | прозрачные текстуры-паттерны поверх дорог, тротуаров, крыш и парков |

## Как пересобрать

В Aseprite MCP или через CLI:

```bash
aseprite -b art/aseprite/player.aseprite --sheet public/sprites/player.png \
  --data public/sprites/player.json --format json-array --list-tags
aseprite -b art/aseprite/zombie.aseprite --sheet public/sprites/zombie.png \
  --data public/sprites/zombie.json --format json-array --list-tags
```

## Как подключено

- `src/render/characterSprites.ts` — загрузка листа, выбор кадра по длительностям, отрисовка с ногами на `feetY`.
- `src/render/Renderer.ts` — игрок и обычные зомби рисуются спрайтами, если лист загрузился; иначе остаётся векторный запасной вариант. Боссы пока векторные.
- Спрайт рисуется без сглаживания, размер привязан к радиусу коллайдера (`radius * 2.7`), поэтому хитбокс и картинка совпадают.

## Что дальше по арту

- Варианты зомби под типы (бегун, танк и т.д.) — сейчас все одного цвета.
- Разворот по направлению движения и атака (выпад).
- Боссы и городские тайлы.
