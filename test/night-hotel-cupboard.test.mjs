import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHotelRoom, createPalette, disposeHotel } from '../src/rooms/night-hotel/index.js';
import { planRoom, roomPositions } from '../src/rooms/night-hotel/room-plan.js';
import { optimizeRoom } from '../src/rooms/night-hotel/optimize.js';

const pixels = () => ({ data: new Uint8ClampedArray(256 * 256 * 4) });
const ctx = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }), getImageData: pixels, createImageData: pixels },
  { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });

test('corridor cupboards have hinged doors, knobs and an approach in front', () => {
  const old = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    let found = 0;
    for (let seed = 0; seed < 40 && !found; seed++) {
      const scene = new THREE.Group(), palette = createPalette();
      const room = optimizeRoom(createHotelRoom(scene, palette, 6, planRoom(seed, 6), roomPositions(seed)[5]));
      try {
        for (const cupboard of room.cupboards) {
          found++;
          assert.equal(cupboard.doors.length, 2);
          for (const { pivot, side, handle } of cupboard.doors) {
            assert.ok(handle, 'each leaf has a knob to reach for');
            assert.ok(Math.abs(pivot.position.x) > 0.4, 'hinge sits at the outer edge');
            assert.equal(Math.sign(pivot.position.x), side);
            pivot.rotation.y = side * 1.75;
          }
          room.group.updateMatrixWorld(true);
          // The approach point stands in front of the doors, clear of the cabinet collider.
          const front = cupboard.target;
          assert.ok(!room.colliders.some(b => front.x > b.minX && front.x < b.maxX && front.z > b.minZ && front.z < b.maxZ),
            'approach is not inside a collider');
        }
      } finally { disposeHotel([room.group], palette); }
    }
    assert.ok(found > 0, 'some corridor room has a low cupboard');
  } finally {
    if (old === undefined) delete globalThis.document; else globalThis.document = old;
  }
});
