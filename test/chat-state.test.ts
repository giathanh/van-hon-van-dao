import test from 'node:test';
import assert from 'node:assert/strict';
import { Conversations, CHAT_KEY, loadChatOpen, mayRest, nextTab, readChatOpen, saveChatOpen } from '../src/client/chat-state.ts';

const memory = (data: Record<string, string> = {}) => ({ getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = String(v); }, data });

test('chat state: open unless the player closed it', () => {
  assert.equal(readChatOpen(null), true);
  assert.equal(readChatOpen(undefined), true);
  assert.equal(readChatOpen('1'), true);
  assert.equal(readChatOpen('0'), false);
});

test('chat state: damaged data falls back to open', () => {
  for (const bad of ['', 'null', 'false', '{"open":false}', 'undefined', '00']) assert.equal(readChatOpen(bad), true, bad);
});

test('chat state: the choice survives a reload', () => {
  const store = memory();
  assert.equal(loadChatOpen(store), true);
  saveChatOpen(store, false);
  assert.equal(store.data[CHAT_KEY], '0');
  assert.equal(loadChatOpen(store), false);
  saveChatOpen(store, true);
  assert.equal(loadChatOpen(store), true);
});

test('chat state: blocked storage never throws', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  assert.equal(loadChatOpen(blocked), true);
  assert.doesNotThrow(() => saveChatOpen(blocked, false));
  assert.equal(loadChatOpen(undefined), true);
  assert.doesNotThrow(() => saveChatOpen(undefined, false));
});

test('the chat rests only while nobody writes, picks an emoji or points at it', () => {
  const idle = { focused: false, picking: false, hovered: false };
  assert.equal(mayRest(idle), true);
  for (const use of Object.keys(idle)) assert.equal(mayRest({ ...idle, [use]: true }), false, use);
});

test('arrow keys go round the channel tabs, other keys stay with the game', () => {
  assert.equal(nextTab('ArrowRight', 2, 3), 0);
  assert.equal(nextTab('ArrowLeft', 0, 3), 2);
  assert.equal(nextTab('Home', 2, 3), 0);
  assert.equal(nextTab('End', 0, 3), 2);
  assert.equal(nextTab('w', 1, 3), undefined);
});

test('drafts, unread markers and history belong to their conversation and character', () => {
  const chat = new Conversations<number>();
  assert.equal(chat.select('friend:An', 'public'), '');
  assert.equal(chat.select('friend:Chi', 'private'), '');
  chat.append('friend:An', 1, true);
  chat.append('guild', 2, true);
  chat.append('friend:Chi', 3, false);
  chat.read();
  assert.deepEqual([...chat.unread], ['friend:An', 'guild']);
  assert.equal(chat.select('friend:An', ''), 'private');
  chat.read();
  assert.deepEqual([...chat.unread], ['guild']);
  chat.select('guild', '');
  assert.equal(chat.select('world', 'old guild'), 'public');
  chat.clearGuild();
  assert.equal(chat.lines.has('guild'), false);
  assert.equal(chat.select('guild', ''), '');
  assert.equal(chat.unread.size, 0);
  for (let i = 0; i < 70; i++) chat.append('world', i, true);
  assert.equal(chat.lines.get('world')?.length, 60);
  chat.reset();
  assert.deepEqual(chat, new Conversations<number>());
});

test('a closed conversation and a blocked sender leave no unread mark behind', () => {
  const chat = new Conversations<string>();
  chat.append('friend:An', 'An', false);
  chat.append('friend:Chi', 'Chi', false);
  chat.append('world', 'Dung', false);
  chat.append('world', 'Binh', false);
  chat.append('guild', 'Dung', false);
  chat.select('friend:An', '');
  chat.select('world', 'draft for An');
  chat.prune(key => key !== 'friend:An', from => from !== 'Dung');
  assert.deepEqual([...chat.lines.keys()], ['friend:Chi', 'world', 'guild']);
  assert.deepEqual(chat.lines.get('world'), ['Binh']);
  assert.deepEqual([...chat.unread], ['friend:Chi', 'world']);
  assert.equal(chat.select('friend:An', ''), '');
});
