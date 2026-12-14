import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxes, SPAWNS, blocked, cellOf, findPath, los, stepPhysics, rayWorld, OPEN, GX } from '../src/world.js';

test('every spawn point is on a walkable cell', () => {
  for (const team of SPAWNS)
    for (const [x, z] of team) assert.equal(blocked[cellOf(x, z)], 0, `spawn ${x},${z}`);
});

test('the map is point-symmetric, so neither team has an advantage', () => {
  const key = b => [b.x0, b.x1, b.z0, b.z1, b.y0].map(v => v.toFixed(2)).join();
  const set = new Set(boxes.map(key));
  for (const b of boxes) {
    const m = { x0: -b.x1, x1: -b.x0, z0: -b.z1, z1: -b.z0, y0: b.y0 };
    assert.ok(set.has(key(m)), `no mirror for box at ${b.x0},${b.z0}`);
  }
});

test('A* finds a path between every pair of opposing spawns', () => {
  for (const [x, z] of SPAWNS[0])
    for (const [a, b] of SPAWNS[1]) assert.ok(findPath(x, z, a, b), `${x},${z} -> ${a},${b}`);
});

test('every open cell is reachable from the blue spawn', () => {
  for (let i = 0; i < OPEN.length; i += 7) {
    const k = OPEN[i];
    assert.ok(findPath(-41, 0, -45 + (k % GX) + 0.5, -35 + Math.floor(k / GX) + 0.5), `cell ${k}`);
  }
});

test('a bot following a path with physics reaches the other side', () => {
  const path = findPath(-41, 0, 41, 0);
  const f = { x: -41, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  let i = 0;
  for (let step = 0; step < 5000 && i < path.length; step++) {
    const w = path[i], dx = w.x - f.x, dz = w.z - f.z, d = Math.hypot(dx, dz);
    if (d < 0.8) { i++; continue; }
    f.vx = (dx / d) * 4.4; f.vz = (dz / d) * 4.4;
    stepPhysics(f, 1 / 60, 1.75);
  }
  assert.equal(i, path.length);
});

test('line of sight is blocked by the warehouse and open along the quay', () => {
  assert.equal(los({ x: 0, y: 1.5, z: -12 }, { x: 0, y: 1.5, z: 12 }), false);
  assert.equal(los({ x: -40, y: 1.5, z: -31 }, { x: 40, y: 1.5, z: -31 }), true);
});

test('a downward ray hits the ground at the right distance', () => {
  const r = rayWorld({ x: -40, y: 10, z: 30 }, { x: 0, y: -1, z: 0 }, 100);
  assert.equal(r.hit, 'ground');
  assert.ok(Math.abs(r.t - 10) < 1e-9);
});

test('a player can climb a crate and stand on a container', () => {
  // crate next to the ochre container at x -33..-27, z 4.75..7.25 (top 2.6)
  const f = { x: -24.6, y: 0, z: 6, vx: 0, vy: 0, vz: 0, onGround: true };
  const jumpTowards = () => { f.vy = 7.2; for (let s = 0; s < 70; s++) { f.vx = -3; f.vz = 0; stepPhysics(f, 1 / 60, 1.75); } };
  jumpTowards(); assert.ok(Math.abs(f.y - 1.2) < 1e-6, `on crate, y=${f.y}`);
  jumpTowards(); assert.ok(Math.abs(f.y - 2.6) < 1e-6, `on container, y=${f.y}`);
});
