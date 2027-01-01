import assert from 'node:assert/strict';
import { matchMaker } from '@colyseus/core';
import { standardRing } from '../dist-server/soul-ring-rules.js';

export const trialRing = (slot = 1) => ({ ...standardRing(slot, 'hunted-' + slot), source: 'hunt' as const });
export const trialRoute = '/api/progression/tribulation';

/** Skip only the 20 second timer. Use the normal server settlement and database transaction. */
export async function settleTrial(room: { roomId: string; sessionId: string }, success: boolean) {
  const world: any = matchMaker.getLocalRoomById(room.roomId), id = room.sessionId;
  const p = world.state.players.get(id);
  assert.ok(world.tribulations.runOf(id));
  if (success) await world.tribulations.settle(id, p, true);
  else {
    p.hp = 0;
    await world.tribulations.failIfDown(id, p);
  }
  assert.equal(world.tribulations.runOf(id), undefined);
}
