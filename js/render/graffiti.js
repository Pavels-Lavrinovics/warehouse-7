// Graffiti: drawn once into a texture atlas, then painted onto the walls by the level shader.
// Every drawing is used in one place only, so nothing on the map repeats.
import * as THREE from 'three';
import { boxes, OFFICE, DIVIDER, ROOM } from '../level.js';

// Letters as pen strokes in a box one unit high, y up
const L = {
  A: [[[0, 0], [0.32, 1], [0.66, 0]], [[0.1, 0.36], [0.58, 0.36]]],
  C: [[[0.62, 0.84], [0.36, 1], [0.08, 0.76], [0.03, 0.4], [0.2, 0.05], [0.46, 0], [0.66, 0.18]]],
  D: [[[0.05, 0], [0.05, 1], [0.36, 0.95], [0.62, 0.66], [0.6, 0.3], [0.36, 0.03], [0.05, 0]]],
  E: [[[0.6, 1], [0.06, 0.97], [0.04, 0.02], [0.62, 0]], [[0.06, 0.52], [0.5, 0.52]]],
  H: [[[0.05, 1], [0.05, 0]], [[0.6, 1], [0.6, 0]], [[0.05, 0.5], [0.6, 0.52]]],
  I: [[[0.12, 1], [0.12, 0]]],
  K: [[[0.05, 1], [0.05, 0]], [[0.6, 1], [0.08, 0.46], [0.64, 0]]],
  L: [[[0.06, 1], [0.04, 0.03], [0.56, 0]]],
  M: [[[0, 0], [0.1, 1], [0.38, 0.35], [0.68, 1], [0.78, 0]]],
  N: [[[0.03, 0], [0.05, 1], [0.58, 0.02], [0.6, 1]]],
  O: [[[0.34, 1], [0.08, 0.8], [0.02, 0.42], [0.18, 0.06], [0.42, 0], [0.64, 0.28], [0.64, 0.68], [0.34, 1]]],
  R: [[[0.05, 0], [0.05, 1], [0.44, 0.96], [0.56, 0.74], [0.4, 0.53], [0.07, 0.48], [0.62, 0]]],
  S: [[[0.58, 0.86], [0.32, 1], [0.08, 0.8], [0.22, 0.56], [0.5, 0.42], [0.56, 0.16], [0.3, 0], [0.03, 0.14]]],
  T: [[[0, 0.97], [0.66, 1]], [[0.33, 0.98], [0.32, 0]]],
  U: [[[0.04, 1], [0.05, 0.28], [0.26, 0], [0.5, 0.08], [0.6, 0.36], [0.6, 1]]],
  V: [[[0, 1], [0.3, 0], [0.62, 1]]],
  X: [[[0, 1], [0.62, 0]], [[0.6, 1], [0.02, 0]]],
  Y: [[[0, 1], [0.3, 0.5]], [[0.62, 1], [0.24, 0]]],
  Z: [[[0.02, 0.97], [0.62, 1], [0.02, 0.02], [0.66, 0]]],
  7: [[[0, 0.98], [0.6, 1], [0.2, 0]]],
  '>': [[[0, 0.5], [1.5, 0.5]], [[1.05, 0.85], [1.5, 0.5], [1.05, 0.15]]],
}; // prettier-ignore

const S = 2048; // atlas size: big pieces 1024 x 512 in the upper half, tags 512 x 256 in the lower half
let seed = 77;
const R = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const width = (c) => Math.max(...L[c].flat().map((q) => q[0]));

function drips(g, points, w, len) {
  for (const [x, y] of points) {
    if (R() < 0.45) continue;
    g.lineWidth = w * R(0.5, 1);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + R(-1, 1), y + len * R(0.15, 1));
    g.stroke();
  }
}

// big letters with straight edges that lean on each other: outline, patchy filling, thin light line
function piece(g, word, fill, edge, x0, y0) {
  const W = 1024,
    H = 512,
    fat = R(56, 68),
    letters = [...word].map((c) => ({ c, h: R(265, 330), a: R(-0.12, 0.3), up: R(-22, 22), w: R(1, 1.3) }));
  const step = (l) => width(l.c) * l.w * l.h * 0.92 + fat * 0.62;
  const total = letters.reduce((n, l) => n + step(l), 0),
    k = Math.min(1.1, (W - 190) / total);
  let x = x0 + (W - total * k) / 2 + fat * 0.3 * k;
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  g.miterLimit = 3;
  const low = [];
  for (const l of letters) {
    const X = (u, v) => [x + (u * l.w * 0.92 + (v - 0.5) * l.a) * l.h * k, y0 + H / 2 + (0.5 - v) * l.h * k + l.up],
      s = seed,
      draw = (w, style, blur, dx = 0, dy = 0) => {
        seed = s; // the same hand for every layer
        g.strokeStyle = g.shadowColor = style;
        g.shadowBlur = blur;
        g.lineWidth = w * k;
        for (const q of L[l.c]) {
          const p = q.map(([u, v]) => X(u + R(-0.05, 0.05), v + R(-0.04, 0.04)));
          g.beginPath();
          p.forEach(([a, b], n) => g[n ? 'lineTo' : 'moveTo'](a + dx, b + dy));
          g.stroke();
          low.push(p.reduce((m, n) => (n[1] > m[1] ? n : m)));
        }
      };
    draw(fat + 26, edge, 5, 9, 9); // shadow side
    draw(fat + 20, edge, 6);
    draw(fat, fill, 0);
    seed = s + 1;
    x += step(l) * k;
  }
  // the filling was sprayed in a hurry: long passes of the can, some places are thin
  g.globalCompositeOperation = 'source-atop';
  g.lineCap = 'round';
  for (let n = 0; n < 70; n++) {
    const y = y0 + R(70, H - 70),
      a = x0 + R(40, W - 200);
    g.strokeStyle = g.shadowColor = n % 3 ? 'rgba(20,20,22,.10)' : 'rgba(225,222,210,.10)';
    g.shadowBlur = 14;
    g.lineWidth = R(8, 34);
    g.beginPath();
    g.moveTo(a, y);
    g.lineTo(a + R(80, 380), y + R(-70, 30));
    g.stroke();
  }
  g.globalCompositeOperation = 'source-over';
  g.shadowBlur = 0;
  g.strokeStyle = edge;
  drips(
    g,
    low.filter(() => R() < 0.4).map(([a, b]) => [a, b + fat * 0.5 * k]),
    5,
    80,
  );
}

// A signature made in one second: the pen hardly leaves the wall, letters are tall, narrow and hard to read
function signature(g, word, color, w, cx, cy, size, x0, y0) {
  const lean = R(0.25, 0.6),
    turn = R(-0.16, 0.1),
    pts = [];
  let x = 0;
  for (const c of word) {
    const t = R(0.75, 1.5),
      up = R(-0.14, 0.14),
      wide = R(0.55, 0.95);
    for (const q of L[c]) {
      pts.push(null); // the pen may lift here
      for (const [u, v] of q) pts.push([x + (u + R(-0.09, 0.09)) * wide + v * t * lean, v * t + up + R(-0.06, 0.06)]);
    }
    x += width(c) * wide + R(0.02, 0.14);
  }
  const X = ([u, v]) => {
    const a = (u - x / 2 - lean / 2) * size,
      b = (0.5 - v) * size;
    return [cx + a * Math.cos(turn) - b * Math.sin(turn), cy + a * Math.sin(turn) + b * Math.cos(turn)];
  };
  // keep it inside its place in the atlas
  const inside = () =>
    pts.every((p) => {
      if (!p) return true;
      const [a, b] = X(p);
      return a > x0 + 34 && a < x0 + 478 && b > y0 + 22 && b < y0 + 226;
    });
  for (let i = 0; i < 40 && !inside(); i++) {
    size *= 0.97;
    cy += (y0 + 128 - cy) * 0.06;
    cx += (x0 + 256 - cx) * 0.03;
  }
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = g.shadowColor = color;
  g.shadowBlur = w * 0.9;
  g.lineWidth = w;
  g.beginPath();
  let prev = null;
  const low = [];
  for (const p of pts) {
    if (!p) {
      if (R() < 0.45) prev = null;
      continue;
    }
    const [a, b] = X(p);
    if (!prev) g.moveTo(a, b);
    else g.quadraticCurveTo(prev[0] + (a - prev[0]) * R(0.2, 0.6), prev[1] + (b - prev[1]) * R(0.4, 0.9), a, b);
    prev = [a, b];
    if (p[1] < 0.1) low.push(prev);
  }
  // the last stroke runs away
  const [a, b] = prev;
  if (R() < 0.5)
    g.quadraticCurveTo(
      a + size * R(0.4, 0.9),
      b + size * R(-0.1, 0.5),
      a - size * R(0.2, 1.8),
      b + size * R(0.15, 0.5),
    );
  else g.quadraticCurveTo(a + size * 0.2, b - size * R(0.2, 0.7), a + size * R(0.4, 0.9), b - size * R(-0.2, 0.9));
  g.stroke();
  g.shadowBlur = 0;
  drips(
    g,
    low.filter(() => R() < 0.4),
    w * 0.4,
    45,
  );
}

// a few signatures by different people next to each other
function tag(g, x0, y0, ...signs) {
  for (const [word, color, w, cx, cy, size] of signs)
    signature(g, word, color, w, x0 + cx * 512, y0 + cy * 256, size, x0, y0);
}

// [word, colour, outline colour]
const PIECES = [
  ['NOVA', '#8b9a9b', '#131416'],
  ['ZERK', '#b9b6aa', '#141822'],
  ['KRUST', '#8f4a38', '#121212'],
  ['VOLT', '#4c6a72', '#111315'],
];
// signatures in one drawing: [word, colour, line width, centre as a share of the drawing, letter height]
const INK = '#101113',
  WHITE = '#cfcdc3',
  RED = '#6f2720',
  BLUE = '#22364f';
const TAGS = [
  [['ECHO', INK, 6, 0.48, 0.45, 112]],
  [['SAINT', INK, 5, 0.42, 0.36, 78], ['KID', RED, 4, 0.7, 0.72, 58]],
  [['DUX', RED, 9, 0.45, 0.5, 125]],
  [['OMEN', INK, 7, 0.45, 0.4, 96], ['ASH', INK, 4, 0.74, 0.76, 50], ['X', INK, 5, 0.12, 0.72, 48]],
  [['RAZOR', WHITE, 6, 0.48, 0.5, 92]],
  [['LUMA', INK, 5, 0.36, 0.34, 74], ['TIK', BLUE, 6, 0.68, 0.64, 82]],
  [['MIRA', BLUE, 7, 0.48, 0.48, 104]],
  [['EXIT>', RED, 9, 0.42, 0.5, 86]],
  [['HEX', INK, 9, 0.4, 0.44, 110], ['NIL', WHITE, 4, 0.76, 0.74, 54]],
  [['NORTH', INK, 5, 0.48, 0.42, 86], ['DOK', INK, 4, 0.3, 0.8, 44]],
  [['TOXY', '#2c4a3e', 8, 0.47, 0.5, 108]],
  [['KIDA', INK, 6, 0.36, 0.42, 88], ['SEK', RED, 5, 0.75, 0.55, 70]],
  [['VANDAL', INK, 6, 0.47, 0.48, 80]],
  [['CORE', WHITE, 7, 0.46, 0.46, 104]],
  [['ASHER', INK, 7, 0.46, 0.4, 82], ['VO', INK, 5, 0.7, 0.78, 56]],
  [['SEKTOR7', RED, 5, 0.47, 0.5, 72]],
]; // prettier-ignore

export function graffitiTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const cell = (x, y, w, h, draw) => {
    g.save();
    g.beginPath();
    g.rect(x + 4, y + 4, w - 8, h - 8);
    g.clip();
    draw();
    g.restore();
  };
  PIECES.forEach((p, i) => {
    const x = (i % 2) * 1024,
      y = (i >> 1) * 512;
    cell(x, y, 1024, 512, () => piece(g, ...p, x, y));
  });
  TAGS.forEach((t, i) => {
    const x = (i % 4) * 512,
      y = 1024 + (i >> 2) * 256;
    cell(x, y, 512, 256, () => tag(g, x, y, ...t));
  });
  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

// Where they are: number of the drawing, wall (axis of its normal, side, coordinate), place along the wall, height, width.
// The drawing is half as high as it is wide.
const W = DIVIDER.x - DIVIDER.hw,
  E = DIVIDER.x + DIVIDER.hw;
const PLACES = {
  pieces: [
    [0, -1, W, 3.4, 1.45, 4.2],
    [0, -1, ROOM.x, 2.4, 1.4, 4],
    [2, 1, -9.98, -11.4, 1.3, 4.4],
    [0, 1, E, 2, 1.45, 4.2],
  ],
  tags: [
    [2, -1, ROOM.z, -15.1, 1.65, 2],
    [0, -1, W, -0.9, 1.9, 1.6],
    [2, -1, ROOM.z, -9.6, 1.75, 2.2],
    [0, 1, -ROOM.x, 9.6, 1.6, 2.6],
    [0, 1, -ROOM.x, 5.2, 1.9, 1.7],
    [0, 1, -ROOM.x, -8, 1.7, 2.2],
    [2, 1, -ROOM.z, -17.2, 1.7, 2],
    [0, -1, W, 11.2, 1.6, 2.2],
    [2, -1, ROOM.z, 8.6, 1.7, 2.4],
    [2, -1, ROOM.z, 13, 1.6, 2],
    [0, -1, ROOM.x, 11, 1.65, 2.2],
    [0, 1, E, 11, 1.7, 2],
    [2, 1, -ROOM.z, 8, 1.7, 2.2],
    [2, 1, OFFICE.z, 11, 1.7, 1.7],
    [0, -1, OFFICE.x, -7.6, 1.6, 2.2],
    [2, 1, -ROOM.z, 12.6, 1.6, 2],
  ],
};

// Rectangles on the walls: the box they lie on and their corners in the wall and in the atlas
export function graffitiQuads() {
  const out = [];
  const put = ([ax, s, at, along, y, w], uv) => {
    const o = ax === 0 ? 2 : 0,
      h = w / 2,
      i = boxes.findIndex(
        (b) =>
          b.vis &&
          Math.abs((s > 0 ? b.b : b.a)[ax] - at) < 1e-3 &&
          b.a[o] <= along - w / 2 && b.b[o] >= along + w / 2 && b.a[1] <= y - h / 2 && b.b[1] >= y + h / 2, // prettier-ignore
      );
    if (i < 0) throw new Error(`graffiti hangs off a wall at ${[ax, at, along]}`);
    const flip = ax === 0 ? -s : s; // text reads from left to right for someone facing the wall
    out.push({
      i,
      ax,
      s,
      corners: [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([p, q]) => {
        const pos = [0, 0, 0];
        pos[ax] = at;
        pos[o] = along + (p * w) / 2;
        pos[1] = y + (q * h) / 2;
        const u = (p * flip + 1) / 2,
          v = (q + 1) / 2;
        return { pos, uv: [uv[0] + u * uv[2], uv[1] + v * uv[3]] };
      }),
    });
  };
  PLACES.pieces.forEach((p, i) => put(p, [(i % 2) / 2, 0.75 - (i >> 1) / 4, 0.5, 0.25]));
  PLACES.tags.forEach((p, i) => put(p, [(i % 4) / 4, 0.375 - (i >> 2) / 8, 0.25, 0.125]));
  return out;
}
