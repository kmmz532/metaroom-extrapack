import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoom, roomPositions } from '../src/rooms/night-hotel/room-plan.js';
import { CELLAR, floorAround } from '../src/rooms/night-hotel/basement.js';
import { serviceLeverPlacement } from '../src/rooms/night-hotel/layout.js';

test('release-lever rooms have a cellar without threats or hiding closets', () => {
  for (let seed = 1; seed < 40; seed++) {
    const plan = planRoom(seed, 7);
    assert.ok(plan.basement && plan.lever && plan.battery);
    assert.equal(plan.threat, null);
    assert.equal(plan.closets, 0);
    assert.equal(roomPositions(seed)[6].depth, CELLAR.depth);
  }
});

test('the stair can be walked and the floor leaves only the opening', () => {
  assert.ok(-CELLAR.floor / CELLAR.steps <= .12);
  assert.ok(Math.abs(CELLAR.steps * CELLAR.tread - (CELLAR.opening.maxZ - CELLAR.opening.minZ)) < 1e-9);
  const area = r => (r.maxX - r.minX) * (r.maxZ - r.minZ);
  const total = floorAround(6.4, CELLAR.depth).reduce((sum, r) => sum + area(r), 0);
  assert.ok(Math.abs(total + area(CELLAR.opening) - 6.4 * CELLAR.depth) < 1e-9);
  assert.equal(serviceLeverPlacement(CELLAR.depth).y, CELLAR.floor);
});
