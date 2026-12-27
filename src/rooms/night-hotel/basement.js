// The cellar under a release-lever room: a stair opening in the floor, a pitch-dark
// stone room below and the lever at its far wall. No fixtures: visitors bring light.
// Coordinates are room-local, before the render mirror.
export const CELLAR = Object.freeze({ floor: -2.6, depth: 12, steps: 22, tread: .2,
  opening: Object.freeze({ minX: -3.2, maxX: -1.9, minZ: -1.4, maxZ: 3.0 }) });

// Stacks that hide the lever from the foot of the stairs: x, z, width, depth, height.
const STACKS = [[-.4, -2.4, 2.0, .7, 1.9], [1.9, -.6, 2.6, .7, 2.1], [.3, 1.6, .7, 2.0, 1.7],
  [2.75, 3.4, .9, .7, 1.2], [-1.0, -4.6, .7, 1.7, 2.0], [1.0, -3.8, 1.0, .7, 1.4]];

// The floor left around the opening.
export function floorAround(width, depth) {
  const o = CELLAR.opening, w = width / 2, d = depth / 2;
  return [{ minX: o.maxX, maxX: w, minZ: -d, maxZ: d },
    { minX: -w, maxX: o.maxX, minZ: o.maxZ, maxZ: d },
    { minX: -w, maxX: o.maxX, minZ: -d, maxZ: o.minZ }];
}

// helpers: box(parent, material, x, y, z, w, h, d), crate(x, baseY, z, w, h, d),
// solid(x, z, w, d) as a world collider and cut(group, x, z, w, d, minY, maxY).
export function buildCellar({ group, palette, width, depth, box, crate, solid, cut }) {
  const { floor, steps, tread, opening: o } = CELLAR;
  const colliders = [], supports = [], rise = -floor / steps;
  const part = () => { const node = new group.constructor(); group.add(node); return node; };
  const middle = r => [(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2, r.maxX - r.minX, r.maxZ - r.minZ];

  for (const [index, r] of floorAround(width, depth).entries()) {
    const [x, z, w, d] = middle(r), slab = part();
    box(slab, palette.stoneFloor, x, -.05, z, w, .1, d);
    cut(slab, x, z, w, d, -.1, 0);
    supports.push({ ...solid(x, z, w, d), id: `cellar-ground-${index}`, levelId: 'ground', topY: 0 });
  }
  box(group, palette.stoneFloor, 0, floor - .05, 0, width, .1, depth);
  supports.push({ ...solid(0, 0, width, depth), id: 'cellar-floor', levelId: 'cellar', topY: floor });
  for (const [x, z, w, d] of [[-width / 2 - .06, 0, .12, depth], [width / 2 + .06, 0, .12, depth],
    [0, -depth / 2 - .06, width, .12], [0, depth / 2 + .06, width, .12]]) {
    const wall = part();
    box(wall, palette.serviceWall, x, floor / 2 - .05, z, w, -floor - .1, d);
    cut(wall, x, z, w, d, floor, -.1);
  }
  const x = (o.minX + o.maxX) / 2, w = o.maxX - o.minX;
  for (let i = 0; i < steps; i++) {
    const z = o.maxZ - tread * (i + .5), topY = -(i + 1) * rise;
    const height = Math.max(.08, topY - floor);
    box(group, palette.stoneFloor, x, topY - height / 2, z, w, height, tread);
    box(group, palette.gold, x, topY - .008, z + tread / 2 - .01, w, .018, .025);
    colliders.push({ ...solid(x, z, w, tread), topY, stair: true });
  }
  // Guard rails on the two open edges; the stair head stays open.
  const length = o.maxZ - o.minZ, centre = (o.maxZ + o.minZ) / 2;
  for (const [rx, rz, rw, rd] of [[o.maxX + .04, centre, .08, length], [x, o.minZ - .04, w, .08]]) {
    const rail = part();
    box(rail, palette.trim, rx, .95, rz, rw, .08, rd);
    const long = rd > rw, span = long ? rd : rw, count = Math.ceil(span / .45);
    for (let i = 0; i <= count; i++) {
      const at = -span / 2 + span * i / count;
      box(rail, palette.trim, rx + (long ? 0 : at), .46, rz + (long ? at : 0), .05, .92, .05);
    }
    colliders.push({ ...solid(rx, rz, rw, rd), minY: -.05 });
  }
  for (const [sx, sz, sw, sd, h] of STACKS) {
    crate(sx, floor, sz, sw, h, sd);
    colliders.push({ ...solid(sx, sz, sw, sd), topY: floor + h });
  }
  // Where a walker lines up before the first step and over the lowest ones. Both are inside
  // the guard rails, so a path planned on the hotel floor runs down the flight.
  const stair = { head: { x, z: o.maxZ + .2 }, foot: { x, z: o.minZ + .25 } };
  return { colliders, supports, stair };
}
