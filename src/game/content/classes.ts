import type { ClassId } from '@/core/save/ClassId';

export const CLASS_COST_CHEVRONS = 3;
export const MAX_CHEVRONS = 6;

export interface ClassDef {
  id: Exclude<ClassId, 'none'>;
  name: string;
  description: string;
  cooldown: number;
  charges?: number;
  refill?: number;
}

export const CLASSES: readonly ClassDef[] = [
  {
    id: 'engineer',
    name: 'Инженер',
    description:
      'Ставит две временные стены. Первый клик — начало, второй — направление. Стена блокирует актёров, но не выстрелы.',
    cooldown: 18,
  },
  {
    id: 'operative',
    name: 'Оперативник',
    description:
      'Бросает мощную гранату в точку клика. Три заряда, после опустошения — перезарядка.',
    cooldown: 0,
    charges: 3,
    refill: 15,
  },
  {
    id: 'spy',
    name: 'Шпион',
    description:
      'Мгновенно телепортируется в точку клика в радиусе 600, даже через стены.',
    cooldown: 9,
  },
  {
    id: 'puppeteer',
    name: 'Кукловод',
    description:
      'Ставит марионетку: она отвлекает обычных зомби и держится до 15 секунд или пока её не уничтожат.',
    cooldown: 18,
  },
  {
    id: 'assault',
    name: 'Штурмовик',
    description:
      'Ставит две турели. Турель копирует одно оружие игрока, кроме оружия по направлению движения.',
    cooldown: 0,
    charges: 2,
    refill: 20,
  },
  {
    id: 'medic',
    name: 'Медик',
    description: 'Ставит лечебную зону, которая восстанавливает HP игроку.',
    cooldown: 18,
  },
  {
    id: 'chemist',
    name: 'Химик',
    description:
      'Разливает кислоту: урон и замедление зомби в области.',
    cooldown: 16,
  },
  {
    id: 'hunter',
    name: 'Охотник',
    description: 'Ставит ловчую сеть, которая почти останавливает зомби.',
    cooldown: 20,
  },
  {
    id: 'sniper',
    name: 'Снайпер',
    description: 'Мощный пробивающий выстрел по линии до точки клика.',
    cooldown: 12,
  },
  {
    id: 'psionic',
    name: 'Психоник',
    description:
      'Создаёт волну в точке клика: урон и отбрасывание обычных зомби.',
    cooldown: 15,
  },
];

export const CLASS_BY_ID = new Map(CLASSES.map((def) => [def.id, def]));

export interface EngineerWall {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  until: number;
}

export interface DecoyState {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  until: number;
}

export interface TurretState {
  x: number;
  y: number;
  defId: string;
  level: number;
  until: number;
  timer: number;
}

export interface ClassState {
  cooldownUntil: number;
  charges: number;
  maxCharges: number;
  refillAt: number;
  engineerStart: { x: number; y: number } | null;
  walls: EngineerWall[];
  decoy: DecoyState | null;
  turrets: TurretState[];
}

export function createClassState(classId: ClassId = 'none'): ClassState {
  const def = classId === 'none' ? undefined : CLASS_BY_ID.get(classId);
  return {
    cooldownUntil: 0,
    charges: def?.charges ?? 0,
    maxCharges: def?.charges ?? 0,
    refillAt: 0,
    engineerStart: null,
    walls: [],
    decoy: null,
    turrets: [],
  };
}

export type AbilityCastResult = 'cast' | 'pending' | 'failed';

export interface ClassAbilityHud {
  classId: ClassId;
  name: string;
  description: string;
  /** 0..3, unlocked at levels 5/10/15. */
  rank: number;
  ready: boolean;
  cooldown: number;
  charges: number;
  maxCharges: number;
  refill: number;
  pending: boolean;
}
