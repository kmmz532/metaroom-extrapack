import test from 'node:test';
import assert from 'node:assert/strict';
import { ambientLight, hotelRoomLightScale } from '../src/plugins/night-hotel/api/sound.js';
import { shojiLighting } from '../src/rooms/which-shoji/lighting.js';
import { HOTEL_AMBIENT } from '../src/plugins/night-hotel/api/atmosphere.js';

test('ordinary hotel rooms receive a modest lighting lift', () => {
  const base = {
    reception: 7.5, ballroom: 7.8, library: 6.0, storage: 5.9,
    bedroom: 6.5, gallery: 6.9, turn: 6.6, maze: 6.3,
    corridor: 7.1, chase: 6.8, finale: 6.8
  };
  for (const [layout, value] of Object.entries(base)) {
    assert.ok(Math.abs(ambientLight(layout, 1) / value - 1.15) < 1e-10, layout);
  }
});

test('shoji lighting stays readable and never pitch black', () => {
  assert.equal(shojiLighting(null, 1).scale, 1.45);
  assert.equal(shojiLighting(null, 0).scale, 1.45);
  assert.ok(shojiLighting(null, 1).ambient >= 0.34);
  assert.equal(shojiLighting({ isBlackout: room => room === 1 }, 1).scale, 0.14);
  assert.equal(shojiLighting({ isDimmed: room => room === 1 }, 1).scale, 0.42);
  const passing = shojiLighting({ encounter: { room: 1, phase: 'passing' } }, 1);
  assert.equal(passing.scale, 0.16);
  assert.ok(passing.ambient >= 0.08, 'passing keeps silhouettes visible');
  // After the encounter finishes, ordinary lighting comes straight back.
  const after = shojiLighting({ encounter: null }, 1);
  assert.equal(after.scale, 1.45);
  assert.ok(after.ambient >= 0.34);
});

test('hotel rooms are never pitch black, even after the threat breaks them', () => {
  // The reported bug: rooms the threat passed through became `broken` and
  // their light scale was 0, so nothing was visible afterwards.
  assert.equal(hotelRoomLightScale({ broken: true }), 0.20);
  assert.equal(hotelRoomLightScale({ passing: true }), 0.16);
  assert.equal(hotelRoomLightScale({ rebound: true }), 0.35);
  assert.equal(hotelRoomLightScale({ unpowered: true }), 0.28);
  assert.equal(hotelRoomLightScale({}), 1);
  // Broken wins over every other state, but still keeps its floor.
  assert.equal(hotelRoomLightScale({ broken: true, passing: true, unpowered: true }), 0.20);
  // Animated states stay above the floor at every point in the cycle.
  for (let clock = 0; clock < 20; clock += 0.05) {
    assert.ok(hotelRoomLightScale({ chase: true, clock, room: 3 }) >= 0.5, `chase ${clock}`);
    assert.ok(hotelRoomLightScale({ warning: true, clock, threatKind: 'echo' }) >= 0.25, `echo ${clock}`);
    assert.ok(hotelRoomLightScale({ warning: true, clock }) >= 0.25, `warning ${clock}`);
  }
  // Absolute light in the darkest hotel state still reads as a dim room,
  // not darkness: ambient base ~6-7.8 (x1.15) times the broken floor.
  assert.ok(ambientLight('bedroom', 1) * hotelRoomLightScale({ broken: true }) > 1.4);
});

test('hotel-wide fill sits halfway between unsuppressed and the dark suppression', () => {
  // Scene hemisphere is 1.9 unsuppressed (too bright); .32 was too dark.
  assert.ok(HOTEL_AMBIENT > 0.6 && HOTEL_AMBIENT < 1.1, `HOTEL_AMBIENT ${HOTEL_AMBIENT}`);
});
