import type { Client } from '@colyseus/core';
import { onlineCharacters } from './character.js';
import { pool } from './db.js';

// Guests without a saved character only participate in world chat.
export const chatGuests = new Set<Client>();

const acceptedFriends = `select c.id, c.name from friendships f
  join characters c on c.id = case when f.sender_id = $1 then f.receiver_id else f.sender_id end
  where f.accepted and (f.sender_id = $1 or f.receiver_id = $1)`;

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

export async function routeChat(client: Client, id: string | undefined, from: string, request: ChatRequest) {
  const current = () => id ? onlineCharacters.get(id)?.chatClient() === client : chatGuests.has(client);
  if (!current()) return;
  const message = { ...request, from };
  if (request.channel === 'world') {
    for (const guest of chatGuests) guest.send('chat', message);
    for (const player of onlineCharacters.values()) player.chatClient()?.send('chat', message);
    return;
  }
  if (!id) return client.send('toast', 'Hãy chọn nhân vật để dùng kênh này');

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
    await Promise.all(rows.map(async member => {
      const recipient = onlineCharacters.get(member.id);
      if (!recipient) return;
      if (recipient.contacts.guildId !== guildId) await recipient.reload();
      if (current() && onlineCharacters.get(member.id) === recipient && recipient.contacts.guildId === guildId) {
        recipient.chatClient()?.send('chat', message);
      }
    }));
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
  friend.send('chat', message);
  client.send('chat', message);
}
