// Limits and choices of blocking, reporting and administration. Shared by server and client.
export const REPORT_REASONS = ['Quấy rối', 'Chửi tục, xúc phạm', 'Spam, quảng cáo', 'Lừa đảo', 'Tên không phù hợp', 'Khác'];
export const REPORT_DAILY_LIMIT = 5;
export const BLOCK_LIMIT = 100;
export const MUTE_MAX_MINUTES = 30 * 24 * 60;

export const ANNOUNCEMENT_KINDS: Record<string, string> = { maintenance: 'Bảo trì', event: 'Sự kiện', general: 'Tin chung' };
export const ANNOUNCEMENT_MAX_LENGTH = 200;
export const ANNOUNCEMENT_MAX_MINUTES = 7 * 24 * 60;
export const ANNOUNCEMENT_COOLDOWN_MS = 10_000;
/** `expiresAt` is in ms since the epoch. */
export interface Announcement { id: string; kind: string; text: string; expiresAt: number }
