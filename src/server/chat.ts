import type { Client } from '@colyseus/core';
import { onlineCharacters } from './character.js';
import { pool } from './db.js';

// Guests without a saved character only participate in world chat.
export const chatGuests = new Set<Client>();

const acceptedFriends = `select c.id, c.name from friendships f
  join characters c on c.id = case when f.sender_id = $1 then f.receiver_id else f.sender_id end
  where f.accepted and (f.sender_id = $1 or f.receiver_id = $1)`;

export const muteText = (until: number) => 'Bạn đang bị cấm chat đến ' +
  new Date(until).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

// What each character said lately, kept only so that a report carries evidence the reporter cannot forge.
// Unfiltered, because moderators have to see what was typed. Each conversation (world, one guild, one friend)
// is kept apart, so talking elsewhere cannot push a line out. A list holds a full hour at the chat rate limit.
// shortcut: in memory, so a restart forgets it; store chat in the database if moderators need older lines.
const HISTORY_MS = 60 * 60_000, HISTORY_LINES = 3600;
type Line = { channel: string; text: string; at: number; seenBy?: string[] };
const history = new Map<string, Map<string, Line[]>>(); // senderId -> 'world', guild id or recipient id -> lines
function record(senderId: string, scope: string, line: Omit<Line, 'at'>) {
  const scopes = history.get(senderId) ?? new Map<string, Line[]>();
  const lines = scopes.get(scope) ?? [];
  lines.push({ ...line, at: Date.now() });
  while (lines.length > HISTORY_LINES || lines[0].at < Date.now() - HISTORY_MS) lines.shift();
  history.set(senderId, scopes.set(scope, lines));
}
setInterval(() => {
  for (const [id, scopes] of history) {
    for (const [scope, lines] of scopes) if (lines.at(-1)!.at < Date.now() - HISTORY_MS) scopes.delete(scope);
    if (!scopes.size) history.delete(id);
  }
}, 10 * 60_000).unref();
/** The lines of `senderId` that `viewerId` was able to read: world chat, and what was delivered to them. */
export function recentChat(senderId: string, viewerId: string) {
  return [...history.get(senderId)?.values() ?? []].flat()
    .filter(line => line.at >= Date.now() - HISTORY_MS && (!line.seenBy || line.seenBy.includes(viewerId)))
    .map(({ channel, text, at }) => ({ channel, text, at }));
}

export async function friendNames(id: string): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>(acceptedFriends + ' order by c.name', [id]);
  return rows.map(row => row.name);
}

type ChatRequest = { channel: 'guild'; guildId: string; text: string } | { channel: 'world'; text: string } | { channel: 'friend'; to: string; text: string };

export function readChat(value: unknown): ChatRequest | undefined {
  if (typeof value === 'string') return { channel: 'world', text: value };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { channel, text, to, guildId } = value as Record<string, unknown>;
  if (typeof text !== 'string') return;
  if (channel === 'guild' && to === undefined && typeof guildId === 'string' && guildId.length <= 64) {
    return { channel, text, guildId };
  }
  if (channel === 'world' && guildId === undefined && to === undefined) return { channel, text };
  if (channel === 'friend' && typeof to === 'string' && to.trim() && to.length <= 24 && !to.includes('\0')) {
    return { channel, text, to };
  }
}

/** `typed` is the message before the word filter, kept as evidence. */
export async function routeChat(client: Client, id: string | undefined, from: string, request: ChatRequest, typed: string) {
  const current = () => id ? onlineCharacters.get(id)?.chatClient() === client : chatGuests.has(client);
  if (!current()) return;
  const message = { ...request, from };
  // Without a character there is nobody to block, report or mute, so such a connection only listens.
  if (!id) return client.send('toast', 'Hãy chọn nhân vật để nhắn tin');
  const mutedUntil = onlineCharacters.get(id)!.contacts.mutedUntil;
  if (mutedUntil > Date.now()) return client.send('toast', muteText(mutedUntil));
  if (request.channel === 'world') {
    record(id, 'world', { channel: 'world', text: typed });
    for (const guest of chatGuests) guest.send('chat', message);
    for (const player of onlineCharacters.values()) if (!player.contacts.blocked.has(id)) player.chatClient()?.send('chat', message);
    return;
  }

  // Each query checks both ends against a single committed snapshot. Never
  // rely on the recipient list or guild cached by a client or a room.
  if (request.channel === 'guild') {
    const { rows } = await pool.query<{ id: string; guild: string }>(
      `select member.id, sender.state->>'guildId' as guild
       from characters sender join characters member
         on member.state->>'guildId' = sender.state->>'guildId'
       where sender.id = $1 and member.id = any($2::uuid[])`, [id, [...onlineCharacters.keys()]]);
    if (!current()) return;
    const guildId = rows[0]?.guild;
    if (!guildId) return client.send('toast', 'Hãy gia nhập bang hội trước khi nhắn tin');
    if (request.guildId !== guildId) return client.send('toast', 'Bang hội đã thay đổi, tin chưa được gửi');
    // Membership can commit before the REST handler reloads the room. In that
    // gap, queue a refresh behind any in-flight reload so contacts arrive first.
    const seenBy: string[] = [];
    await Promise.all(rows.map(async member => {
      const recipient = onlineCharacters.get(member.id);
      if (!recipient) return;
      if (recipient.contacts.guildId !== guildId) await recipient.reload();
      if (current() && onlineCharacters.get(member.id) === recipient && recipient.contacts.guildId === guildId && !recipient.contacts.blocked.has(id)) {
        seenBy.push(member.id);
        recipient.chatClient()?.send('chat', message);
      }
    }));
    record(id, guildId, { channel: 'guild', text: typed, seenBy });
    return;
  }

  const { rows } = await pool.query<{ id: string }>(
    acceptedFriends + ' and c.name = $2', [id, request.to]);
  if (!current()) return;
  if (!rows.length) return client.send('toast', 'Cả hai cần thêm nhau vào danh sách bạn bè để nhắn riêng');
  const sender = onlineCharacters.get(id)!;
  const recipient = onlineCharacters.get(rows[0].id);
  if (!recipient) return client.send('toast', 'Bạn đang ngoại tuyến, chưa gửi được tin. Hãy dùng Thư');
  if (!sender.contacts.friends.includes(request.to)) await sender.reload();
  if (!recipient.contacts.friends.includes(from)) await recipient.reload();
  if (!current()) return;
  const friend = onlineCharacters.get(rows[0].id) === recipient && recipient.chatClient();
  if (!friend) return client.send('toast', 'Bạn đang ngoại tuyến, chưa gửi được tin. Hãy dùng Thư');
  if (!sender.contacts.friends.includes(request.to) || !recipient.contacts.friends.includes(from)) {
    return client.send('toast', 'Chưa đồng bộ được bạn bè, hãy thử lại');
  }
  record(id, rows[0].id, { channel: 'friend', text: typed, seenBy: [rows[0].id] });
  friend.send('chat', message);
  client.send('chat', message);
}
