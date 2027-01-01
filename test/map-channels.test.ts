import assert from 'node:assert/strict';
import test from 'node:test';
import { MapChannels, chooseChannel, fixedMonsterId, limitFor, sameChannel } from '../dist-server/map-channels.js';

test('fill the busiest channel, keeping twenty extra places for parties', () => {
  const room = (channel: number, count: number, friends = 0) => ({ channel, count, friends });
  assert.equal(chooseChannel([room(1, 31), room(2, 59), room(3, 60)]).channel, 2);
  assert.equal(chooseChannel([room(1, 60)]).channel, undefined);
  assert.equal(limitFor(room(1, 60)), 60);
  assert.equal(limitFor(room(1, 60, 1)), 80);
  assert.equal(chooseChannel([room(1, 31), room(2, 79, 1)]).channel, 2);
  assert.deepEqual(chooseChannel([room(1, 31), room(2, 80, 1)]), { channel: 1, apart: 2 });
});

test('sixty seconds continuously empty frees the number and the first channel stays open', () => {
  const channels = new MapChannels(['village', 'cave']);
  const person = () => ({ map: 'village', channel: 0, channelMap: '', partyId: '' });
  const visitors = Array.from({ length: 121 }, person);
  for (const p of visitors) channels.enter(p, visitors);
  assert.deepEqual([visitors[59].channel, visitors[60].channel, visitors[120].channel], [1, 2, 3]);
  const busy = visitors.filter(v => v.channel !== 2);
  assert.deepEqual(channels.close(busy, 0), []);
  assert.deepEqual(channels.close(visitors, 59_999), []);
  assert.deepEqual(channels.close(busy, 60_000), []);
  assert.deepEqual(channels.close(busy, 119_999), []);
  assert.deepEqual(channels.close(busy, 120_000), [{ map: 'village', channel: 2 }]);
  const p = person();
  channels.enter(p, Array.from({ length: 60 }, () => busy[0]).concat(Array.from({ length: 60 }, () => busy[60])));
  assert.equal(p.channel, 2);
  p.map = 'cave';
  channels.enter(p, visitors);
  assert.equal(p.channel, 0);
  assert.deepEqual(channels.open('cave'), []);
  assert.equal(fixedMonsterId('mob-3@2.1'), 'mob-3');
  assert.equal(sameChannel(visitors[0], visitors[60]), false);
  assert.equal(sameChannel(visitors[60], { map: 'village', channel: 0 }), true);
});
