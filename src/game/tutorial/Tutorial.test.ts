import { describe, expect, it } from 'vitest';
import { nextTutorialStep } from '@/game/tutorial/Tutorial';

describe('nextTutorialStep', () => {
  it('движение открывает подсказку про опыт', () => {
    expect(nextTutorialStep('move', 'moved')).toBe('pickup');
  });

  it('чужие сигналы шаг не двигают', () => {
    expect(nextTutorialStep('move', 'picked')).toBe('move');
    expect(nextTutorialStep('pickup', 'moved')).toBe('pickup');
  });

  it('после подбора опыта ждёт левелап', () => {
    expect(nextTutorialStep('pickup', 'picked')).toBe('levelup');
    expect(nextTutorialStep('levelup', 'levelup')).toBe('done');
  });

  it('завершённое обучение не оживает', () => {
    expect(nextTutorialStep('done', 'moved')).toBe('done');
  });
});
