// Use the room's authoritative player, so a REST request still has to pass requireSpot.
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { Client } from '@colyseus/sdk';
import { matchMaker } from '@colyseus/core';
import { ACTIVITY_SPOTS } from '../dist-server/activity-spots.js';
import { canStand } from '../dist-server/terrain.js';
import { waitFor } from './helpers.ts';

export async function activityRoom(t: TestContext, ws: string, token: string) {
  let room = await new Client(ws).joinOrCreate<any>('world', { token });
  room.onMessage('*', () => {});
  const world: any = matchMaker.getLocalRoomById(room.roomId);
  const self = await waitFor(() => world.state.players.get(room.sessionId), 'join');
  let left = false;
  const leave = async () => {
    if (left) return;
    await room.leave();
    await waitFor(() => !world.state.players.has(room.sessionId), 'leave');
    left = true;
  };
  t.after(leave);
  function standAt(id: string) {
    const spot = ACTIVITY_SPOTS.find(s => s.id === id);
    assert.ok(spot && canStand(spot.map, spot), id);
    Object.assign(self, { x: spot.x, y: spot.y, map: spot.map });
  }
  async function reconnect() {
    const ticket = room.reconnectionToken;
    room.reconnection.enabled = false;
    await room.leave(false);
    room = await new Client(ws).reconnect<any>(ticket);
    room.onMessage('*', () => {});
    await waitFor(() => room.state?.players?.get(room.sessionId), 'reconnected');
    assert.equal(world.state.players.get(room.sessionId), self);
  }
  return { self, standAt, reconnect, roomId: room.roomId };
}
