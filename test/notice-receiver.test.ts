import assert from 'node:assert/strict';
import test from 'node:test';
import { noticeReceiver } from '../src/client/economy-notices.ts';

test('display before ACK, retry an interrupted delivery and ACK a replay without repeating it', () => {
  const receiver = noticeReceiver('hero');
  const batch = [{ id: '9007199254740993', text: 'Đã bán' }, { id: '9007199254740994', text: 'Đã bán' }];
  const events: string[][] = [];
  const record = (values: string[]) => events.push(values);
  assert.throws(() => receiver(batch, () => { throw Error('interrupted'); }, record));
  receiver(batch, record, record);
  receiver(batch, record, record);
  const ids = batch.map(n => n.id);
  assert.deepEqual(events, [['Đã bán', 'Đã bán'], ids, ids]);
});

test('receipts survive a lost ACK and are private to the character', () => {
  const data = new Map<string, string>();
  const store = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) };
  const batch = [{ id: '42', text: 'Đã bán' }];
  const displayed: string[] = [];
  for (const name of ['hero', 'hero', 'other']) {
    noticeReceiver(name, store)(batch, () => displayed.push(name), ids => assert.deepEqual(ids, ['42']));
  }
  assert.deepEqual(displayed, ['hero', 'other']);
  assert.deepEqual([...data.values()], ['["42"]', '["42"]']);
});
