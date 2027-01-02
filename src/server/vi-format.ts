// Vietnamese numbers and times without the locale data of Intl: the Node of the game image (Dockerfile) knows only English.
// Shared by server and client. Server code must not call toLocaleString('vi'), test/vi-format.test.ts checks that.

/** 1234567.5 -> '1.234.567,5' */
export const viNumber = (n: number) => n.toLocaleString('en-US').replace(/[.,]/g, (c) => (c === ',' ? '.' : ','));

export const viSeconds = (ms: number) => viNumber(Math.round(ms / 100) / 10);

const VIETNAM_MS = 7 * 3600_000; // UTC+7 all year
/** Hour and day in Vietnam, '00:05 01-01'. */
export function viTime(at: number): string {
  const iso = new Date(at + VIETNAM_MS).toISOString();
  return `${iso.slice(11, 16)} ${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
}
