# Пиксельные эффекты (pixelfx)

Спрайт-листы в `public/fx/` экспортированы из библиотеки
[pixelfx](https://github.com/patch-gg/pixelfx) (MIT). Игра использует их как
чистую косметику: спрайты не влияют на геймплей и свободно отбрасываются,
если ассеты не загрузились.

| Файл | Эффект | Кадров | Размер кадра | Когда играем |
|---|---|---|---|---|
| `bullet-impact` | `impacts/bullet-impact` | 43 | 152×100 | попадание пули по врагу (`hit`) |
| `collect-burst` | `pickups/collect-burst` | 42 | 112×108 | подбор кристалла/аптечки (`pickup`, `heal`) |
| `cartoon-pow` | `explosions/cartoon-pow` | 33 | 184×144 | взрыв (`explosion`: гранаты, миномёт, боссы) |
| `poof` | `spawn/poof` | 49 | 112×92 | смерть зомби (`kill`) |
| `heart-pickup` | `pickups/heart-pickup` | 36 | 56×60 | подбор аптечки (`heal`) |

Часть эффектов адаптирована из открытых работ Sprite Fusion под MIT:
Copyright (c) 2026 Hugo Duprez. У каждого исходника в pixelfx есть заголовок
с точной ссылкой; условия MIT сохраняются.

## Как пересобрать лист

```powershell
cd E:\Daddy2D_Projects\tools\pixelfx
node tools/render.mjs impacts/bullet-impact --sheet
# PNG + JSON появятся в records/impacts/bullet-impact/
Copy-Item records\impacts\bullet-impact\bullet-impact.* E:\Daddy2D_Projects\projects\ProZomboid\public\fx\
```

## Как это подключено

- `src/render/pixelFx.ts` — загрузка листа, пул инстансов, отрисовка в мировых координатах.
- `src/render/Renderer.ts` — мир рисуется в буфер с шагом 2 CSS px и растягивается без сглаживания; камера привязана к пиксельной сетке, HUD и цифры урона остаются чёткими.
- `src/render/Effects.ts` — методы `gunHit`, `pickupBurst`, `deathPoof`, `healBurst`, `bigPow`; мир и текст рисуются разными проходами.
- `src/app/Game.ts` — события `hit`, `kill`, `pickup`, `heal`, `explosion` превращаются в эффекты.
- Лимиты: 16 попаданий, 12 подборов, 10 смертей, 6 лечений, 4 взрыва одновременно; у частых эффектов есть минимальный интервал.
- Попадание разворачивается по горизонтали, если точка попадания левее игрока.
