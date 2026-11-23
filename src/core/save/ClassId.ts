export type ClassId =
  | 'none'
  | 'engineer'
  | 'operative'
  | 'spy'
  | 'puppeteer'
  | 'assault'
  | 'medic'
  | 'chemist'
  | 'hunter'
  | 'sniper'
  | 'psionic';

export const CLASS_IDS: readonly ClassId[] = [
  'none',
  'engineer',
  'operative',
  'spy',
  'puppeteer',
  'assault',
  'medic',
  'chemist',
  'hunter',
  'sniper',
  'psionic',
];

export function normalizeClassId(value: unknown): ClassId {
  return typeof value === 'string' && (CLASS_IDS as readonly string[]).includes(value)
    ? (value as ClassId)
    : 'none';
}
