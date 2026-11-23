import { EVOLVED_WEAPON_BY_ID, type WeaponDef } from './weapons';

export interface EvolutionDef {
  id: string;
  baseWeaponId: string;
  passiveId: string;
  passiveLevel: number;
  weapon: WeaponDef;
  description: string;
}

function evolvedWeapon(id: string): WeaponDef {
  const weapon = EVOLVED_WEAPON_BY_ID.get(id);
  if (!weapon) throw new Error(`Missing evolved weapon: ${id}`);
  return weapon;
}

export const EVOLUTIONS: readonly EvolutionDef[] = [
  {
    id: 'shkval',
    baseWeaponId: 'smg',
    passiveId: 'haste',
    passiveLevel: 5,
    weapon: evolvedWeapon('shkval'),
    description:
      'Эволюция ПП «Оса» + Скорострельность 5. Спаренные стволы на предельном темпе, пули пробивают первую цель.',
  },
  {
    id: 'kartech',
    baseWeaponId: 'shotgun',
    passiveId: 'might',
    passiveLevel: 5,
    weapon: evolvedWeapon('kartech'),
    description:
      'Эволюция Дробовика + Сила 5. Широкий залп тяжёлой картечи, пробивает первую цель.',
  },
  {
    id: 'garpun',
    baseWeaponId: 'crossbow',
    passiveId: 'armor',
    passiveLevel: 5,
    weapon: evolvedWeapon('garpun'),
    description:
      'Эволюция Арбалета + Броня 5. Тяжёлый болт игнорирует броню и пробивает до восьми целей.',
  },
  {
    id: 'cluster',
    baseWeaponId: 'grenade',
    passiveId: 'amount',
    passiveLevel: 2,
    weapon: evolvedWeapon('cluster'),
    description:
      'Эволюция Гранатомёта + Мультивыстрел 2. Два тяжёлых снаряда с большими взрывами.',
  },
  {
    id: 'needle',
    baseWeaponId: 'laser',
    passiveId: 'magnet',
    passiveLevel: 5,
    weapon: evolvedWeapon('needle'),
    description:
      'Эволюция Лазера + Магнит 5. Широкий прожигающий луч, игнорирующий броню.',
  },
  {
    id: 'marksman',
    baseWeaponId: 'rifle',
    passiveId: 'speed',
    passiveLevel: 5,
    weapon: evolvedWeapon('marksman'),
    description:
      'Эволюция Винтовки + Скорость 5. Два быстрых пробивающих выстрела на дальней дистанции.',
  },
  {
    id: 'molotoboy',
    baseWeaponId: 'hammer',
    passiveId: 'vitality',
    passiveLevel: 5,
    weapon: evolvedWeapon('molotoboy'),
    description:
      'Эволюция Молота + Живучесть 5. Тяжёлый удар с широкой взрывной волной.',
  },
  {
    id: 'peklo',
    baseWeaponId: 'flamer',
    passiveId: 'regen',
    passiveLevel: 5,
    weapon: evolvedWeapon('peklo'),
    description:
      'Эволюция Огнемёта + Регенерация 5. Плотное кольцо огня и пробитие.',
  },
  {
    id: 'kometa',
    baseWeaponId: 'rocket',
    passiveId: 'growth',
    passiveLevel: 5,
    weapon: evolvedWeapon('kometa'),
    description:
      'Эволюция Ракетницы + Рост 5. Быстрый снаряд с огромным взрывом.',
  },
  {
    id: 'duelist',
    baseWeaponId: 'pistol',
    passiveId: 'backfire',
    passiveLevel: 5,
    weapon: evolvedWeapon('duelist'),
    description:
      'Эволюция Пистолета + Ответный выстрел 5. Два пистолета с пробивающими пулями.',
  },
  {
    id: 'bombardier',
    baseWeaponId: 'mortar',
    passiveId: 'growth',
    passiveLevel: 5,
    weapon: evolvedWeapon('bombardier'),
    description:
      'Эволюция Миномёта + Рост 5. Два навесных снаряда с широкими взрывами.',
  },
];

export const EVOLUTION_BY_ID = new Map(
  EVOLUTIONS.map((evolution) => [evolution.id, evolution]),
);
