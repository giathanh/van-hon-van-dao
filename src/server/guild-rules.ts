export const RITUAL_GOAL = 5;
export const HONOR_PRICES = { 'dau-hoa': 30, 'quang-hoa': 60 };
export const honorLeft = (state: { honor?: number; honorSpent?: number }) =>
  Math.max(0, (state.honor ?? 0) - (state.honorSpent ?? 0));
