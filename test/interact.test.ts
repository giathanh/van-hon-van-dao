import test from 'node:test';
import assert from 'node:assert/strict';
import { TALK_REACH, decideInteract, type InteractContext } from '../src/client/interact.ts';
import { hasGate } from '../dist-server/passages.js';
import { NIGHT_HERB } from '../dist-server/world-events.js';

const npc = { id: 'truong-thon', name: 'Trưởng Thôn' };
const gatePortal = { id: 'p-village-forest', label: 'Thanh Phong Lâm', to: 'forest' };
const fieldPassage = { id: 'p-village-farm', label: 'Nông Trại', to: 'farm' };

const nearPortal = (portal: typeof gatePortal, dist: number) => ({ portal, dist, gated: hasGate(portal) });

test('only NPC within TALK_REACH talks; beyond TALK_REACH does nothing', () => {
  const near = decideInteract({ nearNpc: { npc, dist: TALK_REACH }, portal: null });
  assert.deepEqual(near.action, { kind: 'talk', npc });
  assert.equal(near.prompt, 'Nói chuyện với Trưởng Thôn');
  assert.equal(near.info, false);
  assert.deepEqual(near.choices, []);

  const far = decideInteract({ nearNpc: { npc, dist: TALK_REACH + 1 }, portal: null });
  assert.deepEqual(far.action, { kind: 'none' });
  assert.equal(far.prompt, '');
  assert.equal(far.info, false);
  assert.deepEqual(far.choices, []);
});

test('only gated portal travels and includes recommended realm when set', () => {
  const plain = decideInteract({ nearNpc: null, portal: nearPortal(gatePortal, 50) });
  assert.deepEqual(plain.action, { kind: 'travel', portal: gatePortal });
  assert.equal(plain.prompt, 'Qua cổng tới Thanh Phong Lâm');
  assert.equal(plain.info, false);
  assert.deepEqual(plain.choices, []);

  const withRealm = decideInteract({ nearNpc: null, portal: nearPortal(gatePortal, 50), portalAdvice: 'nên có Luyện Khí' });
  assert.deepEqual(withRealm.action, { kind: 'travel', portal: gatePortal });
  assert.equal(withRealm.prompt, 'Qua cổng tới Thanh Phong Lâm, nên có Luyện Khí');
});

test('NPC closer than (or equidistant to) gated portal talks; gated portal closer than NPC travels', () => {
  const npcCloser = decideInteract({
    nearNpc: { npc, dist: 40 },
    portal: nearPortal(gatePortal, 80),
    portalAdvice: 'nên có Luyện Khí',
  });
  assert.deepEqual(npcCloser.action, { kind: 'talk', npc });
  assert.equal(npcCloser.prompt, 'Nói chuyện với Trưởng Thôn');
  assert.deepEqual(npcCloser.choices, []);

  const gateCloser = decideInteract({
    nearNpc: { npc, dist: 80 },
    portal: nearPortal(gatePortal, 40),
    portalAdvice: 'nên có Luyện Khí',
  });
  assert.deepEqual(gateCloser.action, { kind: 'travel', portal: gatePortal });
  assert.equal(gateCloser.prompt, 'Qua cổng tới Thanh Phong Lâm, nên có Luyện Khí');
  assert.deepEqual(gateCloser.choices, []);

  const equidistant = decideInteract({
    nearNpc: { npc, dist: 50 },
    portal: nearPortal(gatePortal, 50),
  });
  assert.deepEqual(equidistant.action, { kind: 'talk', npc });
  assert.equal(equidistant.prompt, 'Nói chuyện với Trưởng Thôn');
});

test('gateless passage yields to nearby NPC and adds a travel choice button, or travels alone', () => {
  const withNpc = decideInteract({
    nearNpc: { npc, dist: 90 },
    portal: nearPortal(fieldPassage, 10),
  });
  assert.deepEqual(withNpc.action, { kind: 'talk', npc });
  assert.equal(withNpc.prompt, 'Nói chuyện với Trưởng Thôn');
  assert.equal(withNpc.info, false);
  assert.deepEqual(withNpc.choices, [{ kind: 'travel', label: 'Đi tới Nông Trại' }]);

  const alone = decideInteract({
    nearNpc: null,
    portal: nearPortal(fieldPassage, 10),
  });
  assert.deepEqual(alone.action, { kind: 'travel', portal: fieldPassage });
  assert.equal(alone.prompt, 'Đi tới Nông Trại');
  assert.equal(alone.info, false);
  assert.deepEqual(alone.choices, []);
});

test('Night Herb takes priority over nearby NPC and portal', () => {
  const d = decideInteract({
    nightHerb: NIGHT_HERB.name,
    nearNpc: { npc, dist: 20 },
    portal: nearPortal(gatePortal, 10),
  });
  assert.deepEqual(d.action, { kind: 'herb' });
  assert.equal(d.prompt, `Hái ${NIGHT_HERB.name}`);
  assert.equal(d.info, false);
  assert.deepEqual(d.choices, []);
});

test('farm spot: actionable spot uses primary, passive spot only informs, and F never buys animals', () => {
  const water = { label: 'Tưới nước (-30% giờ)', path: '/farm/water', body: { plot: 0 } };
  const fertilize = { label: 'Bón phân (10 LT, +1 sản lượng)', path: '/farm/fertilize', body: { plot: 0 } };
  const growing = decideInteract({
    nearNpc: null,
    portal: null,
    farmSpot: { text: 'Linh Thảo chín sau 1:20 · Tưới nước (-30% giờ)', primary: water, choices: [fertilize] },
  });
  assert.deepEqual(growing.action, { kind: 'farm', action: water });
  assert.equal(growing.prompt, 'Linh Thảo chín sau 1:20 · Tưới nước (-30% giờ)');
  assert.equal(growing.info, false);
  assert.deepEqual(growing.choices, [{ kind: 'farm', label: fertilize.label, action: fertilize }]);

  const waiting = decideInteract({
    nearNpc: null,
    portal: null,
    farmSpot: { text: 'Linh Thảo chín sau 0:45 (đã tưới, đã bón)', choices: [] },
  });
  assert.deepEqual(waiting.action, { kind: 'info', text: 'Linh Thảo chín sau 0:45 (đã tưới, đã bón)' });
  assert.equal(waiting.prompt, 'Linh Thảo chín sau 0:45 (đã tưới, đã bón)');
  assert.equal(waiting.info, true);
  assert.deepEqual(waiting.choices, []);

  const buyChicken = { label: 'Mua Gà (50 LT)', path: '/farm/animal/buy', body: { animal: 'Gà' } };
  const emptyPen = decideInteract({
    nearNpc: null,
    portal: null,
    farmSpot: { text: 'Chuồng Gà đang trống', choices: [buyChicken] },
  });
  assert.deepEqual(emptyPen.action, { kind: 'info', text: 'Chuồng Gà đang trống' });
  assert.equal(emptyPen.info, true);
  assert.deepEqual(emptyPen.choices, [{ kind: 'farm', label: buyChicken.label, action: buyChicken }]);
});

test('prompt and info flag always match what F does across all cases', () => {
  const harvest = { label: 'Thu hoạch Linh Thảo', path: '/farm/harvest', body: { plot: 0 } };
  const cases: InteractContext<typeof npc>[] = [
    { nearNpc: null, portal: null },
    { nearNpc: { npc, dist: 50 }, portal: null },
    { nearNpc: null, portal: nearPortal(gatePortal, 50) },
    { nearNpc: { npc, dist: 30 }, portal: nearPortal(gatePortal, 60) },
    { nearNpc: { npc, dist: 60 }, portal: nearPortal(gatePortal, 30) },
    { nearNpc: { npc, dist: 60 }, portal: nearPortal(fieldPassage, 10) },
    { nightHerb: NIGHT_HERB.name, nearNpc: { npc, dist: 20 }, portal: nearPortal(gatePortal, 20) },
    { nearNpc: null, portal: null, farmSpot: { text: 'Linh Thảo chín sau 0:10', choices: [] } },
    { nearNpc: null, portal: null, farmSpot: { text: harvest.label, primary: harvest, choices: [] } },
  ];

  for (const ctx of cases) {
    const d = decideInteract(ctx);
    switch (d.action.kind) {
      case 'herb':
        assert.equal(d.prompt, `Hái ${NIGHT_HERB.name}`);
        assert.equal(d.info, false);
        break;
      case 'talk':
        assert.equal(d.prompt, `Nói chuyện với ${d.action.npc.name}`);
        assert.equal(d.info, false);
        break;
      case 'travel':
        assert.ok(d.prompt.includes(d.action.portal.label));
        assert.equal(d.info, false);
        break;
      case 'farm':
        assert.ok(d.prompt.length > 0);
        assert.equal(d.info, false);
        break;
      case 'info':
        assert.equal(d.prompt, d.action.text);
        assert.equal(d.info, true);
        break;
      case 'none':
        assert.equal(d.prompt, '');
        assert.equal(d.info, false);
        break;
    }
  }
});
