import assert from 'node:assert/strict';
import test from 'node:test';
import { DOMAIN, canOpenDomain, domainStage, familyDamagePct, familyOf, mayPull, pulledTo, r9TruePct, strikeMultiplier,
  strongestHeal, strongestSlow, type OpenDomain } from '../dist-server/domain-rules.js';
import { FIELD } from '../dist-server/battlefield.js';
import { duelMap } from '../dist-server/duel-rules.js';
import { YI_JING } from '../dist-server/stats.js';

test('domain unlock, growth, exclusions and nature by Ý Cảnh', () => {
  assert.equal(domainStage(6), undefined);
  assert.equal(DOMAIN.cooldownMs, 60_000);
  for (const rank of [7, 8]) assert.deepEqual(domainStage(rank), { radius: 220, durationMs: 8000 });
  assert.deepEqual(domainStage(9), { radius: 320, durationMs: 10000 });
  assert.ok(canOpenDomain({ realm: 'Quy Nguyên' }));
  assert.equal(canOpenDomain({ realm: 'Thiên Tượng' }), undefined);
  for (const map of [FIELD, duelMap('one')]) assert.ok(canOpenDomain({ realm: 'Chí Tôn', map }));
  const groups = { slow: ['Cấm Chế', 'Thời Gian', 'Không Gian'], heal: ['Nhân Quả', 'Luân Hồi', 'Chân Giả'], damage: ['Sinh Tử', 'Sát Lục'] };
  assert.deepEqual(Object.values(groups).flat().sort(), Object.keys(YI_JING).sort());
  for (const [family, names] of Object.entries(groups)) for (const name of names) assert.equal(familyOf(name), family);
  assert.equal(familyOf(), 'slow');
});

test('overlap never stacks, leaving the circle, channel or map and expiry immediately end each bonus', () => {
  const zone: OpenDomain = { id: 'a', map: 'sea', x: 0, y: 0, channel: 1, radius: 220, until: 8000, family: 'slow', realm: 7, partyId: 'p' };
  const here = { id: 'a', map: 'sea', x: 220, y: 0, channel: 1, partyId: 'p' };
  const pair = (family: OpenDomain['family']) => [{ ...zone, family }, { ...zone, family }];
  const buffs = (who: typeof here, now: number) => [strongestSlow(pair('slow'), who, now), strongestHeal(pair('heal'), who, now), familyDamagePct(pair('damage'), who, now)];
  assert.deepEqual(buffs(here, 1), [30, 2, 8]);
  assert.deepEqual(buffs({ ...here, id: 'ally' }, 1), [30, 2, 0]);
  assert.deepEqual(buffs({ ...here, id: 'other', partyId: '' }, 1), [30, 0, 0]);
  assert.equal(strongestSlow(pair('slow'), { ...here, boss: true }, 1), 15);
  for (const who of [{ ...here, x: 220.01 }, { ...here, channel: 2 }, { ...here, map: 'village' }]) assert.deepEqual(buffs(who, 1), [0, 0, 0]);
  assert.deepEqual(buffs(here, 8000), [0, 0, 0]);
});

test('R8 pulls only living visible ordinary monsters to a permitted point', () => {
  assert.equal(mayPull({ alive: true }, 7), false);
  assert.ok(mayPull({ alive: true }, 8));
  for (const flags of [{ alive: false }, { boss: true }, { hidden: true }, { returning: true }]) assert.ok(!mayPull({ alive: true, ...flags }, 9));
  const from = { x: 100, y: 100 }, centre = { x: 100, y: 0 };
  assert.deepEqual(pulledTo(from, centre, DOMAIN.pullPx, () => true), { x: 100, y: 20 });
  assert.deepEqual(pulledTo(from, centre, DOMAIN.pullPx, p => p.y >= 50), { x: 100, y: 60 });
  assert.deepEqual(pulledTo(from, centre, DOMAIN.pullPx, () => false), from);
});

test('R9 damage and ultimate true share last only while the domain is active', () => {
  const p = { realm: 'Chí Tôn', inDomain: true, domainUntil: 10000 };
  assert.equal(strikeMultiplier(2, p, [], 9999), 2.3);
  assert.equal(strikeMultiplier(2, p, [], 10000), 2);
  assert.equal(r9TruePct('r', p, 9999), 20);
  assert.equal(r9TruePct('w', p, 9999), 0);
  assert.equal(r9TruePct('r', p, 10000), 0);
});
