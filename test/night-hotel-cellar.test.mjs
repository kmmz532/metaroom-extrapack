import test from 'node:test';
import assert from 'node:assert/strict';
import { cellarRooms, planRoom, roomPositions, turnRooms } from '../src/rooms/night-hotel/room-plan.js';
import { CELLAR, floorAround } from '../src/rooms/night-hotel/basement.js';
import { serviceLeverPlacement } from '../src/rooms/night-hotel/layout.js';

test('release-lever rooms have a cellar without threats or hiding closets', () => {
  for (let seed = 1; seed < 40; seed++) {
    const numbers = cellarRooms(seed);
    assert.ok(numbers.length === 1 || numbers.length === 2);
    assert.ok(numbers.every(number => number > 15));
    if (numbers.length === 2) assert.ok(numbers[1] - numbers[0] > 1);
    for (const number of numbers) {
      const plan = planRoom(seed, number);
      assert.ok(plan.basement && plan.lever && plan.battery);
      assert.equal(plan.threat, null);
      assert.equal(plan.closets, 0);
      assert.ok(!turnRooms(seed).includes(number));
      assert.equal(roomPositions(seed)[number - 1].depth, CELLAR.depth);
    }
  }
});

test('the cellar rooms change with the seed', () => {
  const seen = new Set(Array.from({ length: 200 }, (_, seed) => cellarRooms(seed + 1).join()));
  assert.ok(seen.size > 40);
});

test('the stair can be walked and the floor leaves only the opening', () => {
  assert.ok(-CELLAR.floor / CELLAR.steps <= .12);
  assert.ok(Math.abs(CELLAR.steps * CELLAR.tread - (CELLAR.opening.maxZ - CELLAR.opening.minZ)) < 1e-9);
  const area = r => (r.maxX - r.minX) * (r.maxZ - r.minZ);
  const total = floorAround(6.4, CELLAR.depth).reduce((sum, r) => sum + area(r), 0);
  assert.ok(Math.abs(total + area(CELLAR.opening) - 6.4 * CELLAR.depth) < 1e-9);
  assert.equal(serviceLeverPlacement(CELLAR.depth).y, CELLAR.floor);
});
