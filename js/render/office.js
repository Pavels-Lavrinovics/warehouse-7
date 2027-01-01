// The office in the corner: the holes in its ceiling, wooden frames of the openings, pieces of concrete on the floor.
// The walls and the ceiling are boxes in level.js. Nothing here stops anybody.
import * as THREE from 'three';
import { OFFICE } from '../level.js';
import { Parts, fittingMesh, STEEL, MORTAR, WOOD_UP, WOOD_ACROSS } from './fittings.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const RUST = '#5b3a2a',
  CONCRETE = '#8b8880',
  PAINT = '#a9a594';
const mod = (v) => v - Math.floor(v);
const random = (a, b = 0) => mod(Math.sin(a * 127.1 + b * 311.7) * 43758.5453);
// smooth noise along a closed line, t from 0 to 1, n waves
const smooth = (t, n, s) => {
  const x = t * n,
    i = Math.floor(x),
    f = x - i,
    k = f * f * (3 - 2 * f);
  return random(i % n, s) * (1 - k) + random((i + 1) % n, s) * k;
};

// The slab broke off unevenly, more at the bottom than at the top; bars of the reinforcement stick out
// under: how dark the ceiling next to this hole is in the baked light
function hole(p, [x0, x1, z0, z1], seed, under) {
  const size = Math.min(1, (x1 - x0) / 2.9), // the small one is less ragged
    rnd = (a, b = 0) => random(a + seed, b),
    wave = (t, n, s) => smooth(t, n, s + seed),
    cx = (x0 + x1) / 2,
    cz = (z0 + z1) / 2,
    w = (x1 - x0) / 2,
    d = (z1 - z0) / 2,
    y0 = OFFICE.h,
    n = 420;
  const ring = (t) => {
    const s = mod(t) * 4,
      k = (s % 1) * 2 - 1;
    return [[k, -1], [1, k], [-k, 1], [-1, -k]][Math.floor(s) % 4]; // prettier-ignore
  };
  const reach = (t) =>
    0.05 + 0.5 * size * wave(t, 9, 1) * wave(t, 17, 2) + 0.1 * wave(t, 41, 3) + 0.03 * wave(t, 110, 4);
  const rows = [[0, 0], [0.45, 0.004], [0.78, 0.02], [0.9, 0.05], [1, 0.085], [0.97, 0.12], [0.94, OFFICE.slab]]; // prettier-ignore
  p.grid(MORTAR, CONCRETE, n, rows.length - 1, (i, j) => {
    const t = i / n,
      [a, b] = ring(t),
      [r, up] = rows[rows.length - 1 - j],
      o = r * reach(t) + (j > 0 && j < 5 ? 0.03 * (wave(t, 90, 5 + j) - 0.5) : 0);
    return {
      at: [cx + a * w * (1 - o / w), y0 + up, cz + b * d * (1 - o / d)],
      uv: [cx + a * (w - o), cz + b * (d - o) + up],
      shade: [1, 1, 1, 0.85, 0.42, 0.24, 0.15][j] * (j > 3 ? under : 1), // the ceiling around it is darker
    };
  });
  // bars: from both long sides and a few from the short ones; some were bent down by what fell
  const bar = (from, to, drop, r) => {
    const side = V(rnd(from.x, from.z) - 0.5, 0, rnd(from.z, from.x) - 0.5).multiplyScalar(0.07),
      mid = from
        .clone()
        .lerp(to, 0.55)
        .add(side)
        .setY(from.y - drop * 0.2),
      end = to.clone().setY(from.y - drop);
    p.tube(STEEL, RUST, new THREE.CatmullRomCurve3([from, mid, end]), r, { n: 10, sides: 6 });
  };
  for (let i = 0; x0 + 0.2 + i * 0.2 < x1; i++) {
    const x = x0 + 0.13 + i * 0.2 + 0.03 * (rnd(i, 7) - 0.5),
      y = y0 + 0.045;
    if (i === 3 || i === 10) {
      bar(V(x, y, z0 - 0.02), V(x + 0.05, y, z1 + 0.02), 0.02, 0.006); // still goes all the way
      continue;
    }
    if (rnd(i, 8) > 0.2)
      bar(V(x, y, z0 - 0.02), V(x, y, z0 + (0.45 + 0.6 * rnd(i, 9)) * size), 0.34 * rnd(i, 10) ** 2, 0.006);
    if (rnd(i, 11) > 0.35)
      bar(V(x, y, z1 + 0.02), V(x, y, z1 - (0.4 + 0.5 * rnd(i, 12)) * size), 0.3 * rnd(i, 13) ** 2, 0.006);
  }
  for (let i = 0; z0 + 0.25 + i * 0.3 < z1; i++) {
    const z = z0 + 0.2 + i * 0.3 + 0.05 * (rnd(i, 21) - 0.5),
      y = y0 + 0.057,
      s = rnd(i, 22) > 0.5 ? 1 : -1;
    bar(
      V(cx + s * (w + 0.02), y, z),
      V(cx + s * (w - (0.35 + 0.5 * rnd(i, 23)) * size), y, z),
      0.16 * rnd(i, 24),
      0.0045,
    );
  }
  // what fell down
  for (let i = 0; i < 80 * size * size; i++) {
    const r = 0.012 + 0.07 * rnd(i, 31) ** 4,
      a = rnd(i, 32) * 6.283,
      q = 1.6 * size * rnd(i, 33) ** 0.7,
      g = new THREE.IcosahedronGeometry(r, 1),
      v = g.attributes.position,
      uv = [];
    for (let k = 0; k < v.count; k++) {
      const [x, y, z] = [v.getX(k) / r, v.getY(k) / r, v.getZ(k) / r],
        f = 0.72 + 0.5 * mod(Math.sin(Math.round(x * 50) * 1.7 + Math.round(y * 50) * 3.1 + Math.round(z * 50) * 5.3 + i) * 437.5); // prettier-ignore
      v.setXYZ(k, x * r * f * 1.2, Math.max(-0.35, y * f * 0.75) * r, z * r * f);
      uv.push(x * r, z * r + y * r);
    }
    g.computeVertexNormals();
    const at = new THREE.Matrix4()
      .makeRotationY(a * 3)
      .setPosition(cx + Math.cos(a) * q, r * 0.33, cz + Math.sin(a) * q * 1.1);
    p.add(g, uv, MORTAR, CONCRETE, 0.8, at);
  }
}

// A wooden frame around an opening. The wall is `axis` = constant between w0 and w1, the opening goes from a to b.
function frame(p, axis, w0, w1, a, b, y0, y1, seed) {
  const put = (kind, u, y, su, sy, { shade = 0.9, out = 0.012, turn = 0 } = {}) => {
    const c = (w0 + w1) / 2,
      dep = w1 - w0 + out * 2,
      m = new THREE.Matrix4().makeRotationAxis(axis === 'z' ? V(0, 0, 1) : V(1, 0, 0), turn);
    m.setPosition(...(axis === 'z' ? [u, y, c] : [c, y, u]));
    p.box(kind, PAINT, [0, 0, 0], axis === 'z' ? [su, sy, dep] : [dep, sy, su], { shade, matrix: m, r: 0.004 });
  };
  const t = 0.045;
  put(WOOD_UP, a + t / 2, (y0 + y1) / 2, t, y1 - y0, { turn: 0.002 });
  put(WOOD_UP, b - t / 2, (y0 + y1) / 2, t, y1 - y0, { turn: -0.003 });
  put(WOOD_ACROSS, (a + b) / 2, y1 - t / 2, b - a - 2 * t, t, { shade: 0.7 });
  if (y0) put(WOOD_ACROSS, (a + b) / 2, y0 + 0.018, b - a + 0.04, 0.036, { out: 0.045, shade: 1 });
  else put(WOOD_ACROSS, (a + b) / 2, 0.008, b - a - 2 * t, 0.024, { out: 0.02, shade: 0.9 }); // doorstep, hides the cut in the floor
  // flat boards that cover the gap between the frame and the wall; some were torn off
  const board = 0.085,
    sides = [[w0, -1], [w1, 1]]; // prettier-ignore
  sides.forEach(([w, s], i) => {
    const flat = (kind, u, y, su, sy, turn = 0) => {
      const m = new THREE.Matrix4().makeRotationAxis(axis === 'z' ? V(0, 0, 1) : V(1, 0, 0), turn),
        c = w + s * 0.009;
      m.setPosition(...(axis === 'z' ? [u, y, c] : [c, y, u]));
      p.box(kind, PAINT, [0, 0, 0], axis === 'z' ? [su, sy, 0.018] : [0.018, sy, su], { matrix: m, r: 0.004 });
    };
    const low = y0 ? y0 - 0.02 : 0;
    const keep = (k) => random(seed + i * 5, k) > 0.3;
    if (keep(1)) flat(WOOD_UP, a - board / 2 + 0.02, (low + y1) / 2, board, y1 - low, 0.002);
    if (keep(2)) flat(WOOD_UP, b + board / 2 - 0.02, (low + y1) / 2, board, y1 - low, -0.003);
    if (keep(3))
      flat(WOOD_ACROSS, (a + b) / 2, y1 + board / 2 - 0.02, b - a + 0.12, board, 0.006 * (random(seed, i) - 0.5));
  });
}

export function office(scene) {
  const p = new Parts(),
    { x, z } = OFFICE,
    t = 0.2; // thickness of the walls
  OFFICE.holes.forEach((h, i) => hole(p, h, i * 60, i ? 1.5 : 0.55));
  const [door, window, side] = [OFFICE.door, OFFICE.window, OFFICE.side];
  frame(p, 'z', z - t, z, door[0], door[1], 0, 2.2, 3);
  frame(p, 'z', z - t, z, window[0], window[1], 1, 2.3, 4);
  frame(p, 'x', x, x + t, side[0], side[1], 0, 2.2, 6);
  // what is left of the hinges
  for (const y of [0.35, 1.8]) p.box(STEEL, RUST, [door[0] + 0.047, y, z - 0.03], [0.004, 0.1, 0.04], { r: 0.001 });
  scene.add(fittingMesh(p, 'office'));
}
