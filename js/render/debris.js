// Litter on the floor: only a picture, nothing collides with it
import * as THREE from 'three';
import { boxes, ROOM, WIN, WINDOWS_X, WINDOWS_Z, DIVIDER, OFFICE } from '../level.js';
import { paint } from './materials.js';

let seed = 4242;
const R = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pick = (a) => a[(R() * a.length) | 0];
const lin = (h) => new THREE.Color().setRGB(...[16, 8, 0].map((s) => ((h >> s) & 255) / 255).map((c) => c ** 2.2));

const low = boxes.filter((b) => b.a[1] < 0.15 && b.b[1] > 0.02);
const free = (x, z, r) =>
  Math.abs(x) < ROOM.x - r &&
  Math.abs(z) < ROOM.z - r &&
  !low.some((b) => x > b.a[0] - r && x < b.b[0] + r && z > b.a[2] - r && z < b.b[2] + r);

// darker at the bottom, so that things seem to touch the floor
function ground(g, color, rough) {
  const o = paint(g, color, rough, 0),
    p = o.attributes.position,
    c = o.attributes.aCol;
  let top = 0;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  for (let i = 0; i < p.count; i++) {
    const k = 0.45 + 0.55 * Math.min(1, p.getY(i) / Math.max(top, 0.012));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return o;
}
const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  place = (g, x, y, z, yaw, tx = 0, tz = 0) =>
    g.applyMatrix4(
      M.compose(
        new THREE.Vector3(x, y, z),
        Q.setFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      ),
    );
// moves the corners at random; the same corner moves the same way in every triangle
function crumple(g, k) {
  const p = g.attributes.position,
    seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const id = [p.getX(i), p.getY(i), p.getZ(i)].map((n) => n.toFixed(3)).join();
    if (!seen.has(id)) seen.set(id, [R(1 - k, 1 + k), R(1 - k, 1 + k), R(1 - k, 1 + k)]);
    const m = seen.get(id);
    p.setXYZ(i, p.getX(i) * m[0], p.getY(i) * m[1], p.getZ(i) * m[2]);
  }
  return g;
}

const stone = (x, z, s, color) => {
  const g = crumple(new THREE.IcosahedronGeometry(1, 0), 0.4),
    h = s * R(0.25, 0.6);
  g.scale(s * R(0.6, 1.1), h, s * R(0.6, 1.1));
  return ground(place(g, x, h * 0.45, z, R(0, 6.28)), lin(color), 0.95);
};
const flake = (x, z, s, color) => {
  // a flat piece of fallen plaster
  const n = 5 + ((R() * 3) | 0),
    g = crumple(new THREE.CylinderGeometry(s, s * 1.05, 0.012 + s * 0.08, n, 1), 0.3);
  return ground(place(g, x, 0.012, z, R(0, 6.28), R(-0.06, 0.06), R(-0.06, 0.06)), lin(color), 0.95);
};
const brick = (x, z) => {
  const half = R() < 0.55,
    g = crumple(new THREE.BoxGeometry(half ? R(0.08, 0.16) : 0.25, 0.065, 0.12), half ? 0.16 : 0.03),
    up = R() < 0.25;
  return ground(
    place(g, x, up ? 0.06 : 0.033, z, R(0, 6.28), up ? 1.57 : 0, 0),
    lin(pick([0x6b4a3f, 0x74503f, 0x5d433b])),
    0.95,
  );
};
const plank = (x, z) => {
  const l = R(0.4, 1.5),
    g = crumple(new THREE.BoxGeometry(l, 0.022, R(0.07, 0.12)), 0.06);
  return ground(place(g, x, 0.02, z, R(0, 6.28), 0, R(0, 0.03)), lin(pick([0x7d6b50, 0x8a7657, 0x65573f])), 0.9);
};
const paper = (x, z) => {
  const g = new THREE.PlaneGeometry(0.21, 0.297, 3, 3),
    p = g.attributes.position,
    a = R(0, 6.28),
    curl = R(0.1, 1.4);
  for (let i = 0; i < p.count; i++) {
    const d = p.getX(i) * Math.cos(a) + p.getY(i) * Math.sin(a);
    p.setZ(i, Math.max(0, d) ** 2 * curl);
  }
  g.rotateX(-Math.PI / 2);
  return paint(
    place(g, x, R(0.008, 0.016), z, R(0, 6.28)),
    lin(pick([0xa8a499, 0x9a9484, 0xb0ada4, 0x8c8574])),
    0.95,
    0,
  );
};
const glass = (x, z) => {
  const s = R(0.02, 0.075),
    g = crumple(new THREE.CylinderGeometry(s, s, 0.004, 3, 1), 0.5);
  return paint(place(g, x, 0.006, z, R(0, 6.28), R(-0.08, 0.08), R(-0.08, 0.08)), lin(0x59666a), 0.12, 0);
};
const bottle = (x, z) => {
  const g = new THREE.LatheGeometry(
    [[0, 0], [0.033, 0], [0.034, 0.15], [0.014, 0.2], [0.013, 0.25], [0, 0.25]].map((p) => new THREE.Vector2(...p)), // prettier-ignore
    8,
  );
  g.translate(0, -0.12, 0);
  return ground(place(g, x, 0.034, z, R(0, 6.28), Math.PI / 2, 0), lin(pick([0x2c3a2a, 0x3d2f1e, 0x4a5552])), 0.3);
};

export function debris() {
  const out = [],
    grey = [0x8a867b, 0x7c786e, 0x99958a, 0x6c685f],
    add = (make, x, z, r, ...a) => free(x, z, r) && out.push(make(x, z, ...a));
  // a heap: many small bits close to the middle, a few big ones
  const heap = (x, z, size, n) => {
    for (let i = 0; i < n; i++) {
      const a = R(0, 6.28),
        d = size * R() ** 0.8,
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d,
        s = 0.014 + 0.13 * R() ** 3 * (1.3 - d / size);
      if (R() < 0.3) add(flake, px, pz, 0.02, s * 1.6, pick(grey));
      else add(stone, px, pz, 0.02, s, pick(grey));
    }
  };
  // plaster falls off the walls and stays at their foot
  const foot = (x0, z0, x1, z1, nx, nz) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    for (let t = R(0.3, 2); t < len; t += R(0.6, 2.8)) {
      const k = t / len,
        off = R(0.12, 0.5);
      heap(x0 + (x1 - x0) * k + nx * off, z0 + (z1 - z0) * k + nz * off, R(0.25, 0.95), (12 + 50 * R() ** 2) | 0);
      if (R() < 0.35) add(brick, x0 + (x1 - x0) * k + nx * R(0.3, 1), z0 + (z1 - z0) * k + nz * R(0.3, 1), 0.14);
    }
  };
  const { x: X, z: Z } = ROOM,
    W = DIVIDER.x;
  foot(-X, Z, X, Z, 0, -1);
  foot(-X, -Z, OFFICE.x, -Z, 0, 1);
  foot(-X, 3.5, -X, Z, 1, 0);
  foot(-X, -Z, -X, -3.5, 1, 0);
  foot(X, -5, X, Z, -1, 0);
  foot(W - 0.15, -Z, W - 0.15, Z, -1, 0);
  foot(W + 0.15, -Z, W + 0.15, Z, 1, 0);
  // broken panes
  const shards = (x, z, dx, dz) => {
    for (let i = 0; i < 22; i++) add(glass, x + R(-WIN.hw, WIN.hw) * dz + dx * R(0.1, 2.2) ** 1.2, z + R(-WIN.hw, WIN.hw) * dx + dz * R(0.1, 2.2), 0.05); // prettier-ignore
  };
  for (const x of WINDOWS_X) {
    if (R() < 0.7) shards(x, Z - 2.3, 0, 1);
    if (R() < 0.7 && x < OFFICE.x) shards(x, -Z, 0, 1);
  }
  for (const z of WINDOWS_Z) if (R() < 0.8) shards(X - 2.3, z, 1, 0);
  // the open floor
  for (let i = 0; i < 44; i++) heap(R(-X, X), R(-Z, Z), R(0.4, 1.8), (8 + 26 * R()) | 0);
  for (let i = 0; i < 700; i++) add(stone, R(-X, X), R(-Z, Z), 0.05, R(0.008, 0.03), pick(grey));
  for (let i = 0; i < 40; i++) add(brick, R(-X, X), R(-Z, Z), 0.16);
  for (let i = 0; i < 30; i++) add(plank, R(-X, X), R(-Z, Z), 0.5);
  for (let i = 0; i < 9; i++) add(bottle, R(-X, X), R(-Z, Z), 0.15);
  // papers: thrown around the office, a few elsewhere
  for (let i = 0; i < 46; i++) add(paper, R(OFFICE.x, X), R(-Z, OFFICE.z), 0.18);
  for (let j = 0; j < 11; j++) {
    const x = R(-X, X),
      z = R(-Z, Z);
    for (let i = 0; i < 5; i++) add(paper, x + R(-1.3, 1.3), z + R(-1.3, 1.3), 0.18);
  }
  return out;
}
