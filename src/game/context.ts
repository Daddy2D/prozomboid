import type { Random } from '@/core/math/Random';
import type { SpatialHash } from '@/core/math/SpatialHash';
import type { World } from '@/core/ecs/World';
import type { GameEvents } from '@/core/events/GameEvents';
import type { City } from '@/game/city/City';
import type { EntityFactory } from '@/game/EntityFactory';
import type { EntityPools } from '@/game/pools';
import type { RunState } from '@/game/RunState';
import type { BossDirector } from '@/game/systems/bosses';
import type { MetroDirector } from '@/game/systems/metro';
import type { RareDropDirector } from '@/game/systems/rareDrops';
import type { Effects } from '@/render/Effects';

/** Everything a simulation system needs, passed explicitly for testability. */
export interface SimContext {
  world: World;
  run: RunState;
  factory: EntityFactory;
  effects: Effects;
  rng: Random;
  spatial: SpatialHash;
  city: City;
  pools: EntityPools;
  events: GameEvents;
  bosses: BossDirector;
  metro: MetroDirector;
  rareDrops: RareDropDirector;
}
