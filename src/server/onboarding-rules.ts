// Shared onboarding rules for new characters (issue #238). Pure on purpose: used by both server and client.

export const ONBOARDING_STEPS = ['move', 'talk', 'attack', 'pill', 'bag', 'realm'] as const;
export type OnboardingStep = typeof ONBOARDING_STEPS[number];
export const ONBOARDING_DONE = ONBOARDING_STEPS.length;

export function isOnboardingStep(value: unknown): value is OnboardingStep {
  return typeof value === 'string' && (ONBOARDING_STEPS as readonly string[]).includes(value);
}

/** Clamps a stored step into 0..ONBOARDING_DONE; missing or corrupt values default to done so legacy rows never reopen the tutorial. */
export function normalizeOnboardingStep(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 0) return ONBOARDING_DONE;
  return Math.min(ONBOARDING_DONE, n);
}

export function onboardingStepAt(step: number): OnboardingStep | null {
  const normalized = normalizeOnboardingStep(step);
  return normalized < ONBOARDING_DONE ? ONBOARDING_STEPS[normalized] : null;
}

export function isOnboardingDone(step: number): boolean {
  return normalizeOnboardingStep(step) >= ONBOARDING_DONE;
}

/**
 * Computes the next persisted onboarding_step for a client update.
 * Progress is monotonic: a later step arriving before an earlier one (or after a dropped save) advances
 * instead of stalling, while older/duplicate steps never roll progress back.
 * Returns null when the payload is malformed.
 */
export function nextOnboardingStep(current: number, input: { step?: unknown; skip?: unknown }): number | null {
  const cur = normalizeOnboardingStep(current);
  if (input.skip === true) return ONBOARDING_DONE;
  if (!isOnboardingStep(input.step)) return null;
  if (cur >= ONBOARDING_DONE) return ONBOARDING_DONE;
  const idx = ONBOARDING_STEPS.indexOf(input.step);
  return Math.max(cur, Math.min(ONBOARDING_DONE, idx + 1));
}

export interface OnboardingProgress {
  step: number;
  current: OnboardingStep | null;
  total: number;
  done: boolean;
}

export function onboardingProgress(step: number): OnboardingProgress {
  const normalized = normalizeOnboardingStep(step);
  return {
    step: normalized,
    current: onboardingStepAt(normalized),
    total: ONBOARDING_DONE,
    done: normalized >= ONBOARDING_DONE,
  };
}
