import { isoWeekKey } from '@/core/save/Weekly';
import type { StageModifierId } from './stageModifiers';

export interface ContractDef {
  id: string;
  name: string;
  description: string;
  modifierIds: readonly StageModifierId[];
  rewardGold: number;
  rewardMedals: number;
}

export const CONTRACTS: readonly ContractDef[] = [
  {
    id: 'night-shift',
    name: 'Ночная смена',
    description: 'Тьма сгущается, а зомби ускоряются. Опыт и награда — за риск.',
    modifierIds: ['blackout', 'fast'],
    rewardGold: 180,
    rewardMedals: 2,
  },
  {
    id: 'horde-duty',
    name: 'Орден орды',
    description: 'Волны плотнее, враги злее. Выживи и получи награду.',
    modifierIds: ['horde', 'frenzy'],
    rewardGold: 220,
    rewardMedals: 2,
  },
  {
    id: 'iron-quarantine',
    name: 'Железный карантин',
    description: 'Бронированные враги и токсичный туман. Только для упрямых.',
    modifierIds: ['armored', 'toxic'],
    rewardGold: 240,
    rewardMedals: 3,
  },
  {
    id: 'storm-run',
    name: 'Штормовой рейд',
    description: 'Гроза и элита. Быстрый забег с повышенной наградой.',
    modifierIds: ['storm', 'elite'],
    rewardGold: 200,
    rewardMedals: 2,
  },
];

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

export function contractForWeek(date = new Date()): ContractDef {
  const key = isoWeekKey(date);
  return CONTRACTS[hash(key) % CONTRACTS.length] ?? CONTRACTS[0];
}
