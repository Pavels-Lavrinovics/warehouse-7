// Warehouse geometry. Shared by the game and the offline light baker (bake.mjs).
// Large objects are axis-aligned boxes. 1 unit = 1 metre, y is up.
export const K = {
  FLOOR: 0,
  BRICK: 1,
  CONCRETE: 2,
  CORR: 3,
  WOOD: 4,
  METAL: 5,
  PLASTER: 6,
  CARD: 7,
  DARK: 8,
  FRAME: 9,
};
export const ROOM = { x: 20, z: 14, h: 8 };
export const WIN = { y0: 3, y1: 6.2, hw: 1.6, step: 5 };
export const SKYLIGHTS = [
  [-12, -1, 1.2, 5],
  [2.5, 3, 1.2, 5],
  [14, 4, 1.2, 3.5],
]; // cx, cz, half width, half length
// window centres: every WIN.step metres along the long walls (x) and the east wall (z)
export const WINDOWS_X = Array.from({ length: 8 }, (_, k) => -17.5 + WIN.step * k);
export const WINDOWS_Z = [1.5, 6.5, 11.5];
export const GATE = { hw: 3, h: 1.75 }; // opening in the west wall under the half-lowered door
export const DIVIDER = { x: -4, hw: 0.15 }; // wall between the two halls
export const DOORWAY = { x: -17.6, hw: 0.65, h: 2.3 }; // steel door in the south wall, render/fittings.js draws it
// the corner x > 10, z < -5. The ceiling has to stay below the windows (WIN.y0)
export const OFFICE = {
  x: 10,
  z: -5,
  h: 2.8,
  slab: 0.15,
  door: [12, 13.2], // x, in the wall to the hall
  window: [14.5, 18],
  side: [-12, -10.7], // z, a doorway in the west wall
  // in the ceiling, from west to east: x, x, z, z
  holes: [
    [11.5, 13.3, -13.3, -11.7],
    [15.8, 18.7, -12.7, -9.9],
  ],
};
// Blocks for talking about places, such as C4: letters go east from the gate, numbers go south.
// Their borders are the cuts in the concrete floor (see ground() in shaders.js).
export const BLOCK = 4;
export const blockAt = (x, z) =>
  String.fromCharCode(65 + Math.floor((x + ROOM.x) / BLOCK)) + (Math.floor(z / BLOCK) + Math.ceil(ROOM.z / BLOCK) + 1);
export const PLAYER_START = { x: -17.6, z: 12.2, yaw: -Math.PI / 2 + 0.35 };
// more places than enemies, each fight uses a random subset
export const ENEMY_SPAWNS = [
  [-7, -4],
  [-15, -8],
  [3, 6.8],
  [8.5, 9.5],
  [10.5, 0.5],
  [3.5, -9.5],
  [12.5, -9],
  [17, -10.5],
  [17, 8.5],
];

let seed = 1337;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const lin = (h) => [16, 8, 0].map((s) => Math.pow(((h >> s) & 255) / 255, 2.2));

export const FORKLIFT = { x: 13.4 }; // the middle, it looks to -z
// To judge things one kind at a time the page can be opened with ?show=crates,barrels: the building and only these
// groups. Every set needs its own baked light: SHOW=crates,barrels npm run bake. null shows everything.
export const GROUPS = ['crates', 'pallets', 'barriers', 'barrels', 'container', 'racks', 'forklift', 'machines', 'office', 'panels', 'pipes', 'litter', 'graffiti', 'papers']; // prettier-ignore
export const SHOW = globalThis.SHOW ?? null;
for (const g of SHOW ?? []) if (!GROUPS.includes(g)) throw new Error(`no group ${g}, there are ${GROUPS}`);
export const shown = (group) => !SHOW || !group || SHOW.includes(group);
let group = ''; // of the objects that are being added; the building has none

export const boxes = []; // {a:[min], b:[max], kind, col, solid, bake, vis, model, skin}
export const thin = []; // thin details, lit by volume probes
export const beams = []; // slanted beams {a,b,w,h,col}
export const cyls = []; // barrels, pipes {x,y,z,r,h,col}
export const panes = []; // glass panes {c, w, h, axis}

function B(x0, y0, z0, x1, y1, z1, kind, col, o = {}) {
  const b = { a: [x0, y0, z0], b: [x1, y1, z1], kind, col: lin(col), solid: true, bake: true, vis: true, group, ...o };
  if (!o.thin) b.n = boxes.length; // stays the same when some groups are hidden, so every crate keeps its look
  (o.thin ? thin : boxes).push(b);
  return b;
}
const C = (x, y, z, w, h, d, kind, col, o) => B(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, kind, col, o);

const X = ROOM.x,
  Z = ROOM.z,
  H = ROOM.h,
  BR = 0x9a8878;
// floor and the ground outside the gate
B(-X - 0.4, -0.3, -Z - 0.4, X + 0.4, 0, Z + 0.4, K.FLOOR, 0x8b8880);
B(-34, -0.32, -10, -X - 0.4, -0.02, 10, K.FLOOR, 0x7d7c76);

// a wall with a row of windows along an axis
function windowWall(put, from, to, centers) {
  put(from, to, 0, WIN.y0);
  put(from, to, WIN.y1, H);
  let p = from;
  for (const c of centers) {
    put(p, c - WIN.hw, WIN.y0, WIN.y1);
    p = c + WIN.hw;
  }
  put(p, to, WIN.y0, WIN.y1);
}
function windowFrame(c, axis, plane, out) {
  const bar = (u0, u1, v0, v1) =>
    axis === 'x'
      ? B(u0, v0, plane + out * 0.14, u1, v1, plane + out * 0.2, K.METAL, 0x4a4e4c, { thin: true })
      : B(plane + out * 0.14, v0, u0, plane + out * 0.2, v1, u1, K.METAL, 0x4a4e4c, { thin: true });
  const nu = 4,
    nv = 3,
    W = WIN.hw * 2,
    V = WIN.y1 - WIN.y0;
  for (let i = 0; i <= nu; i++) {
    const u = c - WIN.hw + (W * i) / nu;
    bar(u - 0.03, u + 0.03, WIN.y0, WIN.y1);
  }
  for (let j = 0; j <= nv; j++) {
    const v = WIN.y0 + (V * j) / nv;
    bar(c - WIN.hw, c + WIN.hw, v - 0.03, v + 0.03);
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      if (rnd() < 0.3) continue; // broken pane
      const u = c - WIN.hw + (W * (i + 0.5)) / nu,
        v = WIN.y0 + (V * (j + 0.5)) / nv;
      panes.push({
        c: axis === 'x' ? [u, v, plane + out * 0.17] : [plane + out * 0.17, v, u],
        w: W / nu,
        h: V / nv,
        axis,
        d: rnd(),
      });
    }
}
const cxs = WINDOWS_X,
  czs = WINDOWS_Z;
for (const s of [-1, 1]) {
  windowWall(
    (u0, u1, v0, v1) => B(u0, v0, s > 0 ? Z : -Z - 0.4, u1, v1, s > 0 ? Z + 0.4 : -Z, K.BRICK, BR),
    -X - 0.4,
    X + 0.4,
    cxs,
  );
  cxs.forEach((c) => windowFrame(c, 'x', s * Z, s));
}
B(X, 0, -Z, X + 0.4, H, -1, K.BRICK, BR);
windowWall((u0, u1, v0, v1) => B(X, v0, u0, X + 0.4, v1, u1, K.BRICK, BR), -1, Z, czs);
czs.forEach((c) => windowFrame(c, 'z', X, 1));
// west wall with a gate, roller door half down
B(-X - 0.4, 0, -Z, -X, H, -3, K.BRICK, BR);
B(-X - 0.4, 0, 3, -X, H, Z, K.BRICK, BR);
B(-X - 0.4, 4, -3, -X, H, 3, K.BRICK, BR);
B(-X - 0.3, GATE.h, -GATE.hw, -X - 0.2, 4, GATE.hw, K.CORR, 0x7d8480);
B(-X - 0.4, 0, -GATE.hw, -X - 0.3, GATE.h, GATE.hw, K.DARK, 0, { vis: false, bake: false, ghost: true }); // invisible boundary
// steel angles protect the edges of the opening: one flange on the wall, one inside the opening
{
  const w = 0.13,
    t = 0.012,
    steel = [K.FRAME, 0xa8842a, { thin: true }];
  for (const s of [-1, 1]) {
    const [z0, z1] = [s * GATE.hw, s * (GATE.hw + w)].sort((p, q) => p - q),
      [i0, i1] = [s * GATE.hw, s * (GATE.hw - t)].sort((p, q) => p - q);
    B(-X, 0, z0, -X + t, 4 + w, z1, ...steel);
    B(-X - w, 0, i0, -X + t, 4, i1, ...steel);
  }
  B(-X, 4, -GATE.hw, -X + t, 4 + w, GATE.hw, ...steel);
  B(-X - w, 4 - t, -GATE.hw, -X + t, 4, GATE.hw, ...steel);
}

// roof with skylight openings
{
  const xs = [-X - 0.4];
  SKYLIGHTS.forEach((s) => xs.push(s[0] - s[2], s[0] + s[2]));
  xs.push(X + 0.4);
  for (let i = 0; i < xs.length - 1; i++) {
    if (i % 2 === 0) B(xs[i], H, -Z - 0.4, xs[i + 1], H + 0.25, Z + 0.4, K.CORR, 0x6f706c);
    else {
      const s = SKYLIGHTS[(i - 1) / 2];
      B(xs[i], H, -Z - 0.4, xs[i + 1], H + 0.25, s[1] - s[3], K.CORR, 0x6f706c);
      B(xs[i], H, s[1] + s[3], xs[i + 1], H + 0.25, Z + 0.4, K.CORR, 0x6f706c);
      for (let z = s[1] - s[3]; z <= s[1] + s[3] + 0.01; z += 1)
        B(xs[i], H + 0.05, z - 0.025, xs[i + 1], H + 0.12, z + 0.025, K.METAL, 0x55524c, { thin: true });
      B(s[0] - 0.03, H + 0.05, s[1] - s[3], s[0] + 0.03, H + 0.12, s[1] + s[3], K.METAL, 0x55524c, { thin: true });
      for (let z = s[1] - s[3] + 0.5; z < s[1] + s[3]; z += 1)
        for (const q of [-0.6, 0.6])
          if (rnd() < 0.45) panes.push({ c: [s[0] + q, H + 0.08, z], w: 1.2, h: 1, axis: 'y', d: rnd() });
    }
  }
}
// trusses
for (const x of [-15, -8, 0, 7.5, 18]) {
  const col = 0x6b5f55;
  B(x - 0.08, 7.75, -Z, x + 0.08, 7.95, Z, K.METAL, col, { thin: true });
  B(x - 0.08, 6.75, -Z, x + 0.08, 6.9, Z, K.METAL, col, { thin: true });
  for (let i = 0; i < 14; i++) {
    const z = -Z + i * 2,
      u = i % 2;
    beams.push({ a: [x, u ? 7.8 : 6.85, z], b: [x, u ? 6.85 : 7.8, z + 2], w: 0.07, h: 0.07, col: lin(col) });
  }
}
// columns: the boxes stop everything, render/columns.js draws them; skin is the number of the column from 1
for (const [i, [x, z]] of [
  [-15, -5],
  [-15, 5],
  [-8, -5],
  [-8, 5],
  [0, -5],
  [0, 5],
  [7.5, -5],
  [7.5, 5],
  [14, 9.5],
].entries()) {
  C(x, 0, z, 0.55, H, 0.55, K.CONCRETE, 0x908d86, { skin: i + 1 });
  C(x, 0, z, 0.72, 0.5, 0.72, K.CONCRETE, 0x87847c, { skin: i + 1 });
}
// wall between the two halls
const W = (z0, z1, y0, y1) => B(DIVIDER.x - DIVIDER.hw, y0, z0, DIVIDER.x + DIVIDER.hw, y1, z1, K.BRICK, BR);
W(-Z, -7, 0, H);
W(-7, -2.5, 4.4, H);
W(-2.5, 6.5, 0, H);
W(6.5, 8.1, 2.3, H);
W(8.1, Z, 0, H);
// office
const OC = 0xd2cfc2; // whitewash; the shader has its own colours, this is for the baked light
{
  const { x, z, h, slab, door, window: win, side, holes } = OFFICE,
    top = h + slab,
    w = 0.2;
  B(x, 0, z - w, door[0], h, z, K.PLASTER, OC);
  B(door[0], 2.2, z - w, door[1], h, z, K.PLASTER, OC);
  B(door[1], 0, z - w, win[0], h, z, K.PLASTER, OC);
  B(win[0], 0, z - w, win[1], 1, z, K.PLASTER, OC);
  B(win[0], 2.3, z - w, win[1], h, z, K.PLASTER, OC);
  B(win[1], 0, z - w, X, h, z, K.PLASTER, OC);
  B(x, 0, -Z, x + w, h, side[0], K.PLASTER, OC);
  B(x, 2.2, side[0], x + w, h, side[1], K.PLASTER, OC);
  B(x, 0, side[1], x + w, h, z - w, K.PLASTER, OC);
  B(15, 0, -Z, 15.15, h, -9, K.PLASTER, OC);
  const CC = 0xc8c5b9;
  let from = x;
  for (const [x0, x1, z0, z1] of holes) {
    B(from, h, -Z, x0, top, z, K.PLASTER, CC);
    B(x0, h, z1, x1, top, z, K.PLASTER, CC);
    B(x0, h, -Z, x1, top, z0, K.PLASTER, CC);
    from = x1;
  }
  B(from, h, -Z, X, top, z, K.PLASTER, CC);
}

// ---- props ----
const crate = (x, z, s, y = 0, h = s) =>
  C(x, y, z, s, h, s, K.WOOD, [0x9c8159, 0x8d7450, 0xa58a63, 0x7d6a4e][(rnd() * 4) | 0], { group: 'crates' });
const card = (x, y, z, w, h, d) => C(x, y, z, w, h, d, K.CARD, [0x9d7f58, 0xa88a62, 0x8c704d][(rnd() * 3) | 0]);
const barrier = (x, z, w, d) => {
  C(x, 0, z, w, 0.28, d, K.CONCRETE, 0x9b9890, { group: 'barriers' });
  C(x, 0.28, z, w - (w < d ? 0.22 : 0.02), 0.67, d - (w < d ? 0.02 : 0.22), K.CONCRETE, 0x9b9890, {
    group: 'barriers',
  });
};
const barrel = (x, z, col) => {
  cyls.push({ group: 'barrels', x, y: 0, z, r: 0.29, h: 0.88, col: lin(col) });
  C(x, 0, z, 0.52, 0.88, 0.52, K.METAL, col, { vis: false, group: 'barrels' });
};
const pallets = (x, z, n) => {
  for (let i = 0; i < n; i++) {
    C(x, i * 0.15 + 0.1, z, 1.2, 0.045, 0.8, K.WOOD, 0x97815f, { group: 'pallets' });
    for (const q of [-0.52, 0, 0.52]) C(x + q, i * 0.15, z, 0.1, 0.1, 0.8, K.WOOD, 0x7d6b50, { group: 'pallets' });
  }
};

// west hall
C(-11.4, 0, -11.2, 6.1, 2.6, 2.44, K.CORR, 0x3f5a66, { group: 'container' });
crate(-9, 10.4, 1.2);
crate(-10.3, 10.6, 1.2);
crate(-9.6, 10.5, 1, 1.2);
crate(-8.9, 9, 1);
barrier(-13, 6.6, 2.6, 0.6);
barrier(-11, 1.2, 0.6, 2.6);
barrier(-6.6, 2.4, 2.4, 0.6);
crate(-16.4, 1.6, 1.2);
crate(-16.4, 2.9, 1);
crate(-5.2, -9.5, 1.2);
crate(-5.1, -10.8, 1);
pallets(-17.8, 7.2, 7);
pallets(-12.6, -6.4, 4);
pallets(-6, 12.6, 9);
barrel(-7.4, -7.7, 0x3a5b73);
barrel(-6.8, -8.2, 0x7a3a2a);
barrel(-18.9, -5.5, 0x5a5d52);
barrel(-19, -6.2, 0x7a3a2a);
C(-18.9, 0, -10.5, 1.5, 1.1, 3, K.DARK, 0x4b5048, { group: 'machines' });
// racks
group = 'racks';
function rack(x, z0, z1) {
  for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / 3)
    for (const q of [-0.5, 0.5]) C(x + q, 0, z, 0.08, 3.6, 0.08, K.METAL, 0x2f4d66);
  for (const y of [0.18, 1.55, 2.95]) {
    B(x - 0.52, y, z0, x + 0.52, y + 0.07, z1, K.METAL, 0x9a5b2c);
    let z = z0 + 0.5;
    while (z < z1 - 0.4) {
      const d = 0.5 + rnd() * 0.5,
        h = 0.4 + rnd() * 0.7;
      if (rnd() < 0.68) card(x + (rnd() - 0.5) * 0.15, y + 0.07, z + d / 2 - 0.3, 0.7 + rnd() * 0.2, h, d);
      z += d + 0.12;
    }
  }
}
rack(1.6, -12.6, -6.6);
rack(5.4, -12.6, -6.6);
// east hall
group = '';
crate(3.4, 9.6, 1.2);
crate(4.7, 9.5, 1.2);
crate(4, 9.6, 1, 1.2);
crate(3.3, 10.9, 1.2);
crate(8.6, 1, 1.2);
crate(8.5, 2.3, 1);
barrier(4.6, 1.4, 2.6, 0.6);
barrier(-1, 1.5, 0.6, 2.6);
barrier(11.4, 6.2, 2.6, 0.6);
barrier(16.6, 1, 0.6, 2.6);
pallets(0.6, 12.6, 8);
pallets(10.4, 12.4, 5);
pallets(-2.6, -10.5, 6);
barrel(17.9, 12.6, 0x3a5b73);
barrel(18.6, 12.3, 0x3a5b73);
barrel(18.3, 11.6, 0x7a6a2a);
barrel(8.8, -4.3, 0x7a3a2a);
barrel(9.4, -4.6, 0x5a5d52);
C(18.6, 0, 6.2, 1.8, 1.5, 2.6, K.DARK, 0x4a5550, { group: 'machines' });
C(18.6, 1.5, 6, 1.2, 0.5, 1.4, K.METAL, 0x5f6a64, { group: 'machines' });
// forklift: the boxes stop bullets and people and cast shadows, render/forklift.js draws it
const model = { model: true, group: 'forklift' };
C(FORKLIFT.x, 0.35, 2.6, 1.1, 0.75, 1.9, K.METAL, 0xb08a24, model);
C(FORKLIFT.x, 1.1, 3.25, 1, 0.35, 0.6, K.METAL, 0x4a4a48, model);
C(FORKLIFT.x, 0.75, 2.4, 0.5, 0.5, 0.5, K.DARK, 0x2c2c2c, model);
for (const q of [-0.48, 0.48]) {
  C(FORKLIFT.x + q, 1.1, 3.4, 0.06, 1, 0.06, K.DARK, 0x2a2a2a, model);
  C(FORKLIFT.x + q, 1.1, 1.8, 0.06, 1, 0.06, K.DARK, 0x2a2a2a, model);
  C(FORKLIFT.x + q * 0.7, 0, 1.45, 0.1, 2.6, 0.12, K.METAL, 0x3d3d3b, model);
  C(FORKLIFT.x + q * 0.6, 0.08, 0.8, 0.12, 0.05, 1.2, K.METAL, 0x3d3d3b, model);
  C(FORKLIFT.x + q, 0, 1.9, 0.2, 0.55, 0.55, K.DARK, 0x202020, model);
  C(FORKLIFT.x + q, 0, 3.2, 0.2, 0.5, 0.5, K.DARK, 0x202020, model);
}
C(FORKLIFT.x, 2.1, 2.6, 1.05, 0.06, 1.7, K.METAL, 0xb08a24, model);
// office furniture
group = 'office';
C(17.4, 0.72, -6.6, 1.8, 0.05, 0.8, K.WOOD, 0x8a7355);
C(16.6, 0, -6.6, 0.06, 0.72, 0.7, K.METAL, 0x555555);
C(18.2, 0, -6.6, 0.06, 0.72, 0.7, K.METAL, 0x555555);
C(11.4, 0.72, -7.6, 0.8, 0.05, 1.8, K.WOOD, 0x8a7355);
C(11.4, 0, -8.4, 0.7, 0.72, 0.06, K.METAL, 0x555555);
C(11.4, 0, -6.8, 0.7, 0.72, 0.06, K.METAL, 0x555555);
C(14.6, 0, -12.6, 0.7, 1.9, 1, K.METAL, 0x6d756f);
C(14.6, 0, -11.4, 0.7, 1.9, 1, K.METAL, 0x6d756f);
C(19.6, 0, -9, 0.6, 1.3, 1.6, K.METAL, 0x6d756f);
card(16, 0, -13.2, 0.8, 0.6, 0.7);
card(17.4, 0.77, -6.6, 0.5, 0.35, 0.4);
// a door that does not open and electrical cabinets; render/fittings.js draws them and the pipes
group = 'panels';
C(-17.6, 0, 13.96, 1.2, 2.2, 0.1, K.METAL, 0x55625a, { model: true });
C(-12.4, 1.2, 13.93, 0.7, 1, 0.16, K.METAL, 0x6c716c, { model: true });
C(6, 1.2, 13.93, 0.7, 1, 0.16, K.METAL, 0x6c716c, { model: true });
group = '';
// rubble
for (const s of SKYLIGHTS)
  for (let i = 0; i < 26; i++) {
    const x = s[0] + (rnd() - 0.5) * 4.5,
      z = s[1] + (rnd() - 0.5) * 11,
      a = rnd() * 6.28,
      l = 0.08 + rnd() * rnd() * 0.55;
    beams.push({
      a: [x, 0.02, z],
      b: [x + Math.cos(a) * l, 0.02 + rnd() * 0.08, z + Math.sin(a) * l],
      w: 0.05 + rnd() * 0.16,
      h: 0.015 + rnd() * 0.05,
      col: lin([0x7c786e, 0x5b564e, 0x8a7a66][(rnd() * 3) | 0]),
      group: 'litter',
    });
  }

for (const list of [boxes, thin, beams, cyls]) list.splice(0, list.length, ...list.filter((o) => shown(o.group)));

// ---- ray casting ----
export const hit = { t: 0, i: -1, ax: 0, s: 0 };
export function ray(ox, oy, oz, dx, dy, dz, max, skipGhost) {
  let best = max,
    bi = -1,
    bax = 0;
  const ix = 1 / (dx || 1e-9),
    iy = 1 / (dy || 1e-9),
    iz = 1 / (dz || 1e-9);
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i],
      a = b.a,
      c = b.b;
    if (skipGhost && b.ghost) continue;
    let t0 = (a[0] - ox) * ix,
      t1 = (c[0] - ox) * ix;
    if (t0 > t1) {
      const q = t0;
      t0 = t1;
      t1 = q;
    }
    let ax = 0,
      u0 = (a[1] - oy) * iy,
      u1 = (c[1] - oy) * iy;
    if (u0 > u1) {
      const q = u0;
      u0 = u1;
      u1 = q;
    }
    if (u0 > t0) {
      t0 = u0;
      ax = 1;
    }
    if (u1 < t1) t1 = u1;
    if (t0 > t1) continue;
    u0 = (a[2] - oz) * iz;
    u1 = (c[2] - oz) * iz;
    if (u0 > u1) {
      const q = u0;
      u0 = u1;
      u1 = q;
    }
    if (u0 > t0) {
      t0 = u0;
      ax = 2;
    }
    if (u1 < t1) t1 = u1;
    if (t0 > t1 || t0 < 1e-4 || t0 >= best) continue;
    best = t0;
    bi = i;
    bax = ax;
  }
  hit.t = best;
  hit.i = bi;
  hit.ax = bax;
  hit.s = bi < 0 ? 0 : -Math.sign([dx, dy, dz][bax]);
  return bi >= 0;
}

// The outer walls are cut along the ceiling of the office, the floor under the middle of its walls. Points of the
// lightmap outside would otherwise shine into the room, because light is blended between neighbours on one box.
{
  const cut = (b, ax, at) => {
    const rest = { ...b, a: [...b.a], b: [...b.b] };
    b.b[ax] = rest.a[ax] = at;
    boxes.push(rest);
    return rest;
  };
  const floor = boxes.find((b) => b.kind === K.FLOOR && b.b[1] === 0);
  cut(floor, 2, OFFICE.z - 0.1);
  cut(floor, 0, OFFICE.x + 0.1);
  const outer = (test) => boxes.find((b) => b.kind === K.BRICK && b.a[1] === 0 && test(b));
  cut(
    cut(
      outer((b) => b.b[2] === -Z),
      0,
      OFFICE.x,
    ),
    1,
    OFFICE.h,
  ); // north
  const east = outer((b) => b.a[0] === X && b.a[2] === -Z);
  cut(east, 2, OFFICE.z);
  cut(east, 1, OFFICE.h);
}

// ---- lightmap layout: a grid of points on every face, edges included ----
export const AW = 512;
export const faces = [];
export let AH = 0;
{
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!b.bake || !b.vis) continue;
    for (let ax = 0; ax < 3; ax++)
      for (const s of [-1, 1]) {
        const p = s > 0 ? b.b[ax] : b.a[ax];
        if (ax === 1 && ((s < 0 && p <= 0.001) || (s > 0 && p > H))) continue; // bottoms resting on the floor, tops of the roof
        const u = (ax + 1) % 3,
          v = (ax + 2) % 3,
          mid = [0, 1, 2].map((k) => (b.a[k] + b.b[k]) / 2);
        if (ax === 0 && Math.abs(p) > X + 0.35 && Math.abs(mid[0]) < 21) continue;
        if (ax === 2 && Math.abs(p) > Z + 0.35) continue;
        if (ax === 0 && b.a[0] < -21) continue;
        if (ax === 2 && b.a[0] < -21) continue;
        const w = b.b[u] - b.a[u],
          h = b.b[v] - b.a[v];
        const n = (L) => Math.max(2, Math.min(180, Math.round(L / (L > 3 ? 0.25 : 0.16)) + 1));
        faces.push({ i, ax, s, u, v, w, h, nu: n(w), nv: n(h), x: 0, y: 0 });
      }
  }
  const o = faces.map((f, i) => i).sort((p, q) => faces[q].nv - faces[p].nv);
  let x = 0,
    y = 0,
    row = 0;
  for (const i of o) {
    const f = faces[i];
    if (x + f.nu > AW) {
      x = 0;
      y += row;
      row = 0;
    }
    f.x = x;
    f.y = y;
    x += f.nu;
    row = Math.max(row, f.nv);
  }
  AH = y + row;
}
export const faceOf = new Map(faces.map((f, i) => [f.i * 6 + f.ax * 2 + (f.s > 0 ? 1 : 0), i]));
export const PV = { nx: 42, ny: 9, nz: 30, x0: -20.5, y0: 0.25, z0: -14.5, dx: 1, dy: 0.95, dz: 1 };
