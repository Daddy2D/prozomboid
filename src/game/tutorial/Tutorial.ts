export type TutorialStep = 'move' | 'pickup' | 'levelup' | 'done';
export type TutorialSignal = 'moved' | 'picked' | 'levelup';

/**
 * First-run coaching. Pure transition table so the flow is testable without
 * the UI: movement, then XP pickup, then the first level-up closes it.
 */
export function nextTutorialStep(
  step: TutorialStep,
  signal: TutorialSignal,
): TutorialStep {
  if (step === 'done') return 'done';
  if (step === 'move' && signal === 'moved') return 'pickup';
  if (step === 'pickup' && signal === 'picked') return 'levelup';
  if (step === 'levelup' && signal === 'levelup') return 'done';
  return step;
}
