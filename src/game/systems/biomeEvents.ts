import { Random } from '@/core/math/Random';
import { ENEMY_BY_ID } from '@/game/content/enemies';
import { Comp, type Transform } from '@/game/components';
import type { SimContext } from '@/game/context';
import { MODE_TUNING } from '@/game/mode';
import { clampToWorld, isInsideWorld } from '@/game/world';

type BiomeEventId =
  | 'gas'
  | 'steam'
  | 'ghosts'
  | 'procession'
  | 'supply'
  | 'outbreak'
  | 'elite'
  | 'riot'
  | 'echo'
  | 'blackout'
  | 'collapse'
  | 'wail'
  | 'leak'
  | 'ambush'
  | 'swarm'
  | 'tide'
  | 'squall';

const EVENT_RU: Record<BiomeEventId, string> = {
  gas: 'Промзона: утечка газа. Не стой в зелёных лужах.',
  steam: 'Промзона: прорыв пара. Горячие зоны замедляют.',
  ghosts: 'Кладбище: призрачный туман. Ползуны выползли из могил.',
  procession: 'Кладбище: похоронная процессия. Толстяки и ползуны рядом.',
  supply: 'Карантин: сброшены припасы. Забери их.',
  outbreak: 'Карантин: прорыв оцепления. Бегуны и крикуны рядом.',
  elite: 'Центр: элитная волна. Держи дистанцию.',
  riot: 'Центр: бунт. Бомберы и громилы прорываются.',
  echo: 'Метро: эхо в тоннелях. Твари почувствовали тебя.',
  blackout: 'Метро: отключение света. Видимость падает.',
  collapse: 'Промзона: обрушение. Громилы и бомберы рядом.',
  wail: 'Кладбище: плач. Крикуны зовут орду.',
  leak: 'Карантин: утечка. Ядовитые лужи и толстяки.',
  ambush: 'Центр: засада. Бегуны со всех сторон.',
  swarm: 'Метро: роение. Ползуны и копатели.',
  tide: 'Порт: прилив. Вода замедляет.',
  squall: 'Порт: шквал. Видимость падает, бегуны рядом.',
};

/**
 * Simple automatic biome events. They fire while the player is inside the
 * matching district and give a reason to keep moving or react.
 */
export class BiomeEventDirector {
  private rng = new Random(1);
  private nextAt = 50;

  reset(seed: number, now = 0): void {
    this.rng = new Random(seed ^ 0x7f4a7c15);
    this.nextAt = now + 50;
  }

  update(ctx: SimContext): void {
    const { run } = ctx;
    if (run.time < run.visibilityEventUntil) {
      run.visibility *= run.visibilityEventMul;
    } else {
      run.visibilityEventMul = 1;
    }

    if (run.time < this.nextAt) return;

    const event = this.eventForBiome(run.biome);
    if (!event) {
      this.nextAt = run.time + 20;
      return;
    }

    this.trigger(ctx, event);
    this.nextAt = run.time + this.rng.range(55, 95);
  }

  private eventForBiome(biome: string): BiomeEventId | null {
    const pools: Record<string, BiomeEventId[]> = {
      industrial: ['gas', 'steam', 'collapse'],
      cemetery: ['ghosts', 'procession', 'wail'],
      quarantine: ['supply', 'outbreak', 'leak'],
      center: ['elite', 'riot', 'ambush'],
      metro: ['echo', 'blackout', 'swarm'],
      harbor: ['tide', 'squall'],
    };
    const pool = pools[biome];
    return pool ? this.rng.pick(pool) : null;
  }

  private trigger(ctx: SimContext, event: BiomeEventId): void {
    const { run, world, factory } = ctx;
    const transform = world.get<Transform>(run.player, Comp.Transform);
    if (!transform) return;

    ctx.events.emit({
      type: 'biomeEvent',
      variant: event,
      message: EVENT_RU[event],
      x: transform.x,
      y: transform.y,
    });

    switch (event) {
      case 'gas':
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * Math.PI * 2 + this.rng.range(-0.4, 0.4);
          const distance = 90 + this.rng.range(0, 160);
          const x = transform.x + Math.cos(angle) * distance;
          const y = transform.y + Math.sin(angle) * distance;
          if (ctx.city.overlaps(x, y, 40)) continue;
          factory.createZone(x, y, 110, 8, 0.35, '#8a7f45');
        }
        break;
      case 'steam':
        for (let i = 0; i < 3; i += 1) {
          const angle = this.rng.angle();
          const distance = 100 + this.rng.range(0, 140);
          const x = transform.x + Math.cos(angle) * distance;
          const y = transform.y + Math.sin(angle) * distance;
          if (ctx.city.overlaps(x, y, 36)) continue;
          factory.createZone(x, y, 100, 6, 0.5, '#b9c6c8');
        }
        break;
      case 'ghosts':
        this.spawnBurst(ctx, 'crawler', 5, transform, 1.1);
        break;
      case 'procession':
        this.spawnBurst(ctx, 'bloater', 4, transform, 1.15);
        this.spawnBurst(ctx, 'crawler', 2, transform, 1.15);
        break;
      case 'supply': {
        let dropX = transform.x + 320;
        let dropY = transform.y;
        for (let attempt = 0; attempt < 16; attempt += 1) {
          const angle = this.rng.angle();
          const distance = 250 + this.rng.range(0, 350);
          const x = transform.x + Math.cos(angle) * distance;
          const y = transform.y + Math.sin(angle) * distance;
          if (ctx.city.overlaps(x, y, 34)) continue;
          dropX = x;
          dropY = y;
          break;
        }
        const drop = clampToWorld(dropX, dropY);
        dropX = drop.x;
        dropY = drop.y;
        run.supplyDrop = {
          x: dropX,
          y: dropY,
          expiresAt: run.time + 30,
        };
        for (let i = 0; i < 3; i += 1) {
          const angle = this.rng.angle();
          const distance = this.rng.range(0, 46);
          factory.createPickup(
            dropX + Math.cos(angle) * distance,
            dropY + Math.sin(angle) * distance,
            'health',
            0.22,
          );
        }
        for (let i = 0; i < 5; i += 1) {
          const angle = this.rng.angle();
          const distance = this.rng.range(0, 54);
          factory.createPickup(
            dropX + Math.cos(angle) * distance,
            dropY + Math.sin(angle) * distance,
            'xp',
            8,
          );
        }
        break;
      }
      case 'outbreak':
        this.spawnBurst(ctx, 'runner', 6, transform, 1.2);
        this.spawnBurst(ctx, 'screamer', 2, transform, 1.2);
        break;
      case 'elite':
        this.spawnBurst(ctx, 'runner', 6, transform, 1.25, true);
        break;
      case 'riot':
        this.spawnBurst(ctx, 'bomber', 4, transform, 1.2, true);
        this.spawnBurst(ctx, 'brute', 2, transform, 1.25, true);
        break;
      case 'echo':
        this.spawnBurst(ctx, 'burrower', 5, transform, 1.15);
        break;
      case 'blackout':
        run.visibilityEventMul = 0.5;
        run.visibilityEventUntil = run.time + 8;
        run.visibility *= run.visibilityEventMul;
        this.spawnBurst(ctx, 'crawler', 4, transform, 1.2);
        break;
      case 'collapse':
        this.spawnBurst(ctx, 'brute', 2, transform, 1.2);
        this.spawnBurst(ctx, 'bomber', 2, transform, 1.2);
        break;
      case 'wail':
        this.spawnBurst(ctx, 'screamer', 3, transform, 1.15);
        this.spawnBurst(ctx, 'crawler', 4, transform, 1.15);
        break;
      case 'leak':
        for (let i = 0; i < 4; i += 1) {
          const angle = this.rng.angle();
          const distance = 80 + this.rng.range(0, 150);
          const x = transform.x + Math.cos(angle) * distance;
          const y = transform.y + Math.sin(angle) * distance;
          if (ctx.city.overlaps(x, y, 38)) continue;
          factory.createZone(x, y, 100, 7, 0.45, '#8a7f45');
        }
        this.spawnBurst(ctx, 'bloater', 3, transform, 1.2);
        break;
      case 'ambush':
        this.spawnBurst(ctx, 'runner', 7, transform, 1.2);
        break;
      case 'swarm':
        this.spawnBurst(ctx, 'crawler', 6, transform, 1.15);
        this.spawnBurst(ctx, 'burrower', 2, transform, 1.15);
        break;
      case 'tide':
        for (let i = 0; i < 5; i += 1) {
          const angle = this.rng.angle();
          const distance = 70 + this.rng.range(0, 180);
          const x = transform.x + Math.cos(angle) * distance;
          const y = transform.y + Math.sin(angle) * distance;
          if (ctx.city.overlaps(x, y, 42)) continue;
          factory.createZone(x, y, 120, 8, 0.6, '#6f8f9a');
        }
        this.spawnBurst(ctx, 'drowned', 4, transform, 1.15);
        break;
      case 'squall':
        run.visibilityEventMul = 0.75;
        run.visibilityEventUntil = run.time + 8;
        run.visibility *= run.visibilityEventMul;
        this.spawnBurst(ctx, 'runner', 5, transform, 1.2);
        break;
    }
  }

  private spawnBurst(
    ctx: SimContext,
    defId: string,
    count: number,
    origin: Transform,
    hp: number,
    elite = false,
  ): void {
    const def = ENEMY_BY_ID.get(defId);
    if (!def) return;
    const tuning = MODE_TUNING[ctx.run.mode];
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + this.rng.range(-0.3, 0.3);
      const distance = 260 + this.rng.range(0, 180);
      const x = origin.x + Math.cos(angle) * distance;
      const y = origin.y + Math.sin(angle) * distance;
      if (
        !isInsideWorld(x, y, def.radius + 6) ||
        ctx.city.overlaps(x, y, def.radius + 6)
      ) {
        continue;
      }
      ctx.factory.createEnemy(
        def,
        x,
        y,
        hp * tuning.enemyHpMul,
        tuning.enemyDamageMul,
        tuning.enemySpeedMul,
        elite,
      );
    }
  }
}
