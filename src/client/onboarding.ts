// New player onboarding flow (issue #238). Pure on purpose (no DOM or Phaser at load time): test/onboarding.test.ts loads this file directly.
import type { OnboardingStep } from '../server/onboarding-rules';

export const MOVE_THRESHOLD = 40;
export const CLIENT_ONBOARDING_STEPS: readonly OnboardingStep[] = ['move', 'talk', 'attack', 'pill', 'bag', 'realm'];
const DONE = CLIENT_ONBOARDING_STEPS.length;

function normalizeStep(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < 0) return DONE;
  return Math.min(DONE, n);
}

export interface OnboardingContext {
  touch: boolean;
  nearNpc?: boolean;
  npcName?: string;
  hasHealPill?: boolean;
  fullVitals?: boolean;
  panelOpen?: boolean;
  skillsFolded?: boolean;
  menuFolded?: boolean;
}

export interface OnboardingView {
  stepIndex: number;
  total: number;
  step: OnboardingStep;
  title: string;
  body: string;
  selectors: string[];
}

export type OnboardingPayload = { step: OnboardingStep } | { skip: true };

/** Returns step title and concise Vietnamese guidance tailored to keyboard/mouse or touch controls. */
export function onboardingCopy(step: OnboardingStep, ctx: OnboardingContext): { title: string; body: string } {
  const { touch, nearNpc, npcName, hasHealPill = true, fullVitals = false, panelOpen = false } = ctx;
  switch (step) {
    case 'move':
      return {
        title: 'Di chuyển',
        body: touch
          ? 'Chạm hoặc giữ ngón tay trên bản đồ để đi quanh Sương Khẩu.'
          : 'Dùng W A S D hoặc bấm chuột trái vào mặt đất để đi quanh Sương Khẩu.',
      };
    case 'talk':
      if (nearNpc) {
        const who = npcName || 'người trong thôn';
        return {
          title: 'Nói chuyện',
          body: touch
            ? `Gần ${who} rồi — chạm nút gợi ý phía dưới để nói chuyện.`
            : `Gần ${who} rồi — bấm F hoặc bấm nút gợi ý phía dưới để nói chuyện.`,
        };
      }
      return {
        title: 'Nói chuyện',
        body: touch
          ? 'Đi tới gần Trưởng Thôn hoặc người trong thôn rồi chạm nút gợi ý hiện phía dưới.'
          : 'Đi tới gần Trưởng Thôn hoặc người trong thôn rồi bấm F để nói chuyện.',
      };
    case 'attack':
      return {
        title: 'Đánh quái',
        body: touch
          ? 'Đi theo mũi tên vàng ra bìa rừng, tới gần Linh Thỏ rồi chạm nút chiêu phía dưới để đánh.'
          : 'Đi theo mũi tên vàng ra bìa rừng, tới gần Linh Thỏ rồi bấm Space hoặc 1–4 để ra chiêu.',
      };
    case 'pill':
      if (!hasHealPill) {
        return {
          title: 'Dùng đan',
          body: touch
            ? 'Mở Túi đồ để luyện hoặc dùng đan dược, hoặc mua Hồi Xuân Đan ở Cửa hàng.'
            : 'Mở Túi đồ (B) để luyện hoặc dùng đan dược, hoặc mua Hồi Xuân Đan ở Cửa hàng.',
        };
      }
      if (fullVitals) {
        return {
          title: 'Dùng đan',
          body: touch
            ? 'Khí huyết và linh lực đang đầy — chạm chiêu 3 để hao chút linh lực rồi chạm ô Hồi Xuân Đan.'
            : 'Khí huyết và linh lực đang đầy — bấm 3 để hao chút linh lực rồi bấm H uống Hồi Xuân Đan.',
        };
      }
      return {
        title: 'Dùng đan',
        body: touch
          ? 'Chạm ô Hồi Xuân Đan ở cuối hàng chiêu để hồi đầy khí huyết và linh lực.'
          : 'Bấm H hoặc chọn ô Hồi Xuân Đan trên hàng chiêu để hồi đầy khí huyết và linh lực.',
      };
    case 'bag':
      return {
        title: 'Mở Túi đồ',
        body: touch
          ? 'Chạm nút Túi đồ ở cụm nút góc phải dưới để xem vật phẩm và luyện đan.'
          : 'Bấm B hoặc chọn nút Túi đồ ở góc phải dưới để xem vật phẩm và luyện đan.',
      };
    case 'realm':
      if (panelOpen) {
        return {
          title: 'Xem cách lên tầng',
          body: touch
            ? 'Chạm thẻ Tu luyện trên thanh thẻ để xem tu vi, số tầng và cách độ kiếp.'
            : 'Chọn thẻ Tu luyện bên trái bảng (hoặc bấm K) để xem tu vi, số tầng và cách độ kiếp.',
        };
      }
      return {
        title: 'Xem cách lên tầng',
        body: touch
          ? 'Chạm Nhân vật ở góc phải dưới rồi chọn thẻ Tu luyện để xem tu vi và cách độ kiếp.'
          : 'Bấm K (hoặc mở Nhân vật rồi chọn thẻ Tu luyện) để xem tu vi, số tầng và cách độ kiếp.',
      };
  }
}

/** DOM selectors to highlight for the active onboarding step. Empty when the world canvas beacon is the cue. */
export function onboardingSelectors(step: OnboardingStep, ctx: OnboardingContext): string[] {
  const { nearNpc, hasHealPill = true, fullVitals = false, panelOpen = false, skillsFolded = false, menuFolded = false } = ctx;
  switch (step) {
    case 'move':
      return [];
    case 'talk':
      return nearNpc ? ['#goi'] : [];
    case 'attack':
      return skillsFolded ? ['#chieu .thu'] : ['#chieu [data-do="normal"]', '#chieu [data-do="q"]'];
    case 'pill':
      if (!hasHealPill) return menuFolded ? ['#muc .thu'] : ['#muc [data-do="bag"]'];
      if (skillsFolded) return ['#chieu .thu'];
      return fullVitals ? ['#chieu [data-do="e"]', '#chieu [data-do="pill"]'] : ['#chieu [data-do="pill"]'];
    case 'bag':
      return menuFolded ? ['#muc .thu'] : ['#muc [data-do="bag"]'];
    case 'realm':
      if (panelOpen) return ['#hoso-the [data-section="Tu luyện"]'];
      return menuFolded ? ['#muc .thu', '#minh'] : ['#muc [data-do="char"]', '#minh'];
  }
}

export interface StepChange {
  advanced: boolean;
  finished: boolean;
}

/** Tracks local onboarding progress, keeps it monotonic against server patches, and persists each transition. */
export class OnboardingTracker {
  private step: number = DONE;
  private moveOrigin?: { x: number; y: number; map: string };
  private earlyPill = false;
  private persist: (payload: OnboardingPayload) => void;

  constructor(persist: (payload: OnboardingPayload) => void) {
    this.persist = persist;
  }

  get stepIndex(): number { return this.step; }
  get current(): OnboardingStep | null { return this.step < DONE ? CLIENT_ONBOARDING_STEPS[this.step] : null; }
  get done(): boolean { return this.step >= DONE; }

  /** Initializes state when a character enters the world. */
  load(serverStep: unknown) {
    this.step = normalizeStep(serverStep);
    this.moveOrigin = undefined;
    this.earlyPill = false;
  }

  /** Merges a subsequent server patch without rolling back optimistic client advances. */
  sync(serverStep: unknown) {
    const next = normalizeStep(serverStep);
    if (next > this.step) {
      this.step = next;
      if (this.step > 0) this.moveOrigin = undefined;
    }
  }

  /** Resets on logout so no previous character's state leaks to the next login. */
  reset() {
    this.step = DONE;
    this.moveOrigin = undefined;
    this.earlyPill = false;
  }

  /** Completes step 0 once the player moves far enough from their starting spot (or changes map). */
  recordMove(x: number, y: number, map: string): StepChange {
    if (this.current !== 'move') return { advanced: false, finished: false };
    if (!this.moveOrigin) {
      this.moveOrigin = { x, y, map };
      return { advanced: false, finished: false };
    }
    if (map !== this.moveOrigin.map || Math.hypot(x - this.moveOrigin.x, y - this.moveOrigin.y) >= MOVE_THRESHOLD) {
      return this.complete('move');
    }
    return { advanced: false, finished: false };
  }

  /** Completes the named step if it is active. Drinking a pill early is remembered so the player cannot soft-lock. */
  complete(step: OnboardingStep): StepChange {
    if (this.done) return { advanced: false, finished: false };
    const idx = CLIENT_ONBOARDING_STEPS.indexOf(step);
    if (step === 'pill' && idx > this.step) this.earlyPill = true;
    if (idx !== this.step) return { advanced: false, finished: false };
    this.step = Math.min(DONE, this.step + 1);
    if (step === 'move') this.moveOrigin = undefined;
    this.persist({ step });
    return { advanced: true, finished: this.done };
  }

  /** Auto-completes the pill step if the player already drank their starter pill earlier in this session and has none left. */
  checkEarlyPill(hasHealPill: boolean): StepChange {
    if (this.current === 'pill' && this.earlyPill && !hasHealPill) {
      return this.complete('pill');
    }
    return { advanced: false, finished: false };
  }

  /** Permanently skips the remaining steps for this character. */
  skip(): boolean {
    if (this.done) return false;
    this.step = DONE;
    this.moveOrigin = undefined;
    this.persist({ skip: true });
    return true;
  }

  /** Builds the current HUD card model, or null once finished/skipped. */
  view(ctx: OnboardingContext): OnboardingView | null {
    const step = this.current;
    if (!step) return null;
    const { title, body } = onboardingCopy(step, ctx);
    return {
      stepIndex: this.step,
      total: DONE,
      step,
      title,
      body,
      selectors: onboardingSelectors(step, ctx),
    };
  }
}
