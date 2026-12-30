import fs from 'fs';
// SHOW=crates,barrels bakes the building with only these groups for ?show=crates,barrels; SHOW= the empty building
if (process.env.SHOW !== undefined) globalThis.SHOW = process.env.SHOW.split(',').filter(Boolean);
const L = await import('./js/level.js');
const OUT = L.SHOW ? `js/stage/${L.SHOW.join('-') || 'empty'}.js` : 'js/lightdata.js';
const { boxes, faces, ray, hit, AW, AH, faceOf, PV, ROOM } = L;
console.log('boxes', boxes.length, 'faces', faces.length, 'atlas', AW, AH);
const N = AW * AH;
let E = new Float32Array(N * 3),
  nE = new Float32Array(N * 3);
const valid = new Uint8Array(N);
const inside = (p) =>
  boxes.some((b) => !b.ghost && [0, 1, 2].every((k) => p[k] > b.a[k] + 1e-4 && p[k] < b.b[k] - 1e-4));
// A ray misses the surface it starts on, so a point that touches another box would get light through it: move it 1 cm away
const clear = (p, own) => {
  boxes.forEach((b, n) => {
    if (n === own || b.ghost) return;
    if (![0, 1, 2].every((k) => p[k] > b.a[k] - 1e-3 && p[k] < b.b[k] + 1e-3)) return;
    for (let k = 0; k < 3; k++)
      for (const [side, s] of [
        [b.a, -1],
        [b.b, 1],
      ]) {
        if (Math.abs(p[k] - side[k]) > 1e-3) continue;
        const q = [...p];
        q[k] = side[k] + s * 0.01;
        if (!inside(q)) p[k] = q[k];
      }
  });
  return p;
};
const pos = (f, i, j) => {
  const b = boxes[f.i],
    p = [0, 0, 0],
    e = 0.012;
  p[f.ax] = (f.s > 0 ? b.b : b.a)[f.ax] + f.s * 0.004;
  p[f.u] = b.a[f.u] + Math.min(Math.max((f.w * i) / (f.nu - 1), Math.min(e, f.w / 3)), f.w - Math.min(e, f.w / 3));
  p[f.v] = b.a[f.v] + Math.min(Math.max((f.h * j) / (f.nv - 1), Math.min(e, f.h / 3)), f.h - Math.min(e, f.h / 3));
  return clear(p, f.i);
};
for (const f of faces)
  for (let j = 0; j < f.nv; j++)
    for (let i = 0; i < f.nu; i++) valid[(f.y + j) * AW + f.x + i] = inside(pos(f, i, j)) ? 0 : 1;
const out = [0, 0, 0];
function radiance(p, x, y, z) {
  if (!ray(p[0], p[1], p[2], x, y, z, 200, true)) {
    if (y <= 0) {
      out[0] = 0.5;
      out[1] = 0.5;
      out[2] = 0.47;
      return;
    }
    const s = (7 * (1 + 2 * y)) / 3;
    let k = 0.7;
    if (p[1] + y * (((x > 0 ? ROOM.x : -ROOM.x) - p[0]) / x || 99) > ROOM.h - 0.1) k = 0.95;
    if (p[0] < -ROOM.x + 1 || (x < 0 && p[1] + y * ((-ROOM.x - p[0]) / x) < 2)) k = 1;
    out[0] = 0.87 * s * k;
    out[1] = 0.94 * s * k;
    out[2] = 1 * s * k;
    return;
  }
  const b = boxes[hit.i],
    id = faceOf.get(hit.i * 6 + hit.ax * 2 + (hit.s > 0 ? 1 : 0));
  if (id === undefined) {
    out[0] = out[1] = out[2] = 0.02;
    return;
  }
  const f = faces[id],
    h = [p[0] + x * hit.t, p[1] + y * hit.t, p[2] + z * hit.t];
  const i = Math.round(((h[f.u] - b.a[f.u]) / f.w) * (f.nu - 1)),
    j = Math.round(((h[f.v] - b.a[f.v]) / f.h) * (f.nv - 1)),
    o = ((f.y + Math.min(Math.max(j, 0), f.nv - 1)) * AW + f.x + Math.min(Math.max(i, 0), f.nu - 1)) * 3;
  for (let c = 0; c < 3; c++) out[c] = b.col[c] * 0.85 * E[o + c];
}
const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i) {
    f /= b;
    r += f * (i % b);
    i = (i / b) | 0;
  }
  return r;
};
const H2 = Array.from({ length: 1024 }, (_, i) => [halton(i + 1, 2), halton(i + 1, 3)]);
function gather(p, ax, s, n) {
  // E/pi, cosine-weighted
  const ru = Math.random(),
    rv = Math.random();
  let r = 0,
    g = 0,
    b = 0;
  for (let k = 0; k < n; k++) {
    const u = (H2[k][0] + ru) % 1,
      a = 6.28318 * ((H2[k][1] + rv) % 1),
      q = Math.sqrt(u),
      d = [0, 0, 0];
    d[ax] = s * Math.sqrt(1 - u);
    d[(ax + 1) % 3] = q * Math.cos(a);
    d[(ax + 2) % 3] = q * Math.sin(a);
    radiance(p, d[0], d[1], d[2]);
    r += out[0];
    g += out[1];
    b += out[2];
  }
  return [r / n, g / n, b / n];
}
function fill() {
  // covered points take the average of their neighbours on the face
  for (const f of faces)
    for (let it = 0; it < 3; it++) {
      const done = [];
      for (let j = 0; j < f.nv; j++)
        for (let i = 0; i < f.nu; i++) {
          const o = (f.y + j) * AW + f.x + i;
          if (valid[o] && valid[o] !== 3) continue;
          if (valid[o] === 3) continue;
          let c = 0,
            s = [0, 0, 0];
          for (const [a, b] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const x = i + a,
              y = j + b;
            if (x < 0 || y < 0 || x >= f.nu || y >= f.nv) continue;
            const q = (f.y + y) * AW + f.x + x;
            if (!valid[q]) continue;
            c++;
            for (let k = 0; k < 3; k++) s[k] += nE[q * 3 + k];
          }
          if (c) done.push([o, s.map((v) => (v / c) * 0.7)]);
        }
      for (const [o, s] of done) {
        valid[o] = 3;
        nE.set(s, o * 3);
      }
    }
  for (let i = 0; i < N; i++) if (valid[i] === 3) valid[i] = 0;
}
for (const n of [64, 64, 96, 420]) {
  const t = Date.now();
  for (const f of faces)
    for (let j = 0; j < f.nv; j++)
      for (let i = 0; i < f.nu; i++) {
        const o = (f.y + j) * AW + f.x + i;
        if (valid[o]) nE.set(gather(pos(f, i, j), f.ax, f.s, n), o * 3);
      }
  fill();
  E.set(nE);
  console.log('pass', n, (Date.now() - t) / 1e3);
}
// light denoising within a face
for (const f of faces) {
  if (f.nu < 4 || f.nv < 4) continue;
  const t = [];
  for (let j = 0; j < f.nv; j++)
    for (let i = 0; i < f.nu; i++) {
      let w = 0,
        s = [0, 0, 0];
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const x = i + a,
            y = j + b;
          if (x < 0 || y < 0 || x >= f.nu || y >= f.nv) continue;
          const q = (f.y + y) * AW + f.x + x;
          if (!valid[q]) continue;
          const k = (a ? 1 : 2) * (b ? 1 : 2);
          w += k;
          for (let c = 0; c < 3; c++) s[c] += k * E[q * 3 + c];
        }
      t.push(w && valid[(f.y + j) * AW + f.x + i] ? s.map((v) => v / w) : null);
    }
  t.forEach((v, k) => {
    if (v) nE.set(v, ((f.y + ((k / f.nu) | 0)) * AW + f.x + (k % f.nu)) * 3);
  });
}
E.set(nE);
// volume probes: 6 directions
const { nx, ny, nz } = PV,
  P = new Float32Array(nx * ny * nz * 6 * 3),
  ok = new Uint8Array(nx * ny * nz);
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = [PV.x0 + i * PV.dx, PV.y0 + j * PV.dy, PV.z0 + k * PV.dz],
        o = (k * ny + j) * nx + i;
      if (Math.abs(p[0]) > ROOM.x || Math.abs(p[2]) > ROOM.z || p[1] > ROOM.h || inside(p)) continue;
      ok[o] = 1;
      for (let d = 0; d < 6; d++) P.set(gather(p, d >> 1, d & 1 ? -1 : 1, 200), (d * nx * ny * nz + o) * 3);
    }
for (let it = 0; it < 4; it++) {
  const add = [];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const o = (k * ny + j) * nx + i;
        if (ok[o]) continue;
        const q = [];
        for (const [a, b, c] of [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ]) {
          const x = i + a,
            y = j + b,
            z = k + c;
          if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
          const w = (z * ny + y) * nx + x;
          if (ok[w]) q.push(w);
        }
        if (q.length) add.push([o, q]);
      }
  for (const [o, q] of add)
    for (let d = 0; d < 6; d++)
      for (let c = 0; c < 3; c++)
        P[(d * nx * ny * nz + o) * 3 + c] = q.reduce((s, w) => s + P[(d * nx * ny * nz + w) * 3 + c], 0) / q.length;
  for (const [o] of add) ok[o] = 1;
}
const rgbe = (A) => {
  const n = A.length / 3,
    o = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const m = Math.max(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
    if (m < 1e-6) continue;
    const e = Math.ceil(Math.log2(m)),
      s = 255 / 2 ** e;
    for (let c = 0; c < 3; c++) o[i * 4 + c] = Math.min(255, Math.round(A[i * 3 + c] * s));
    o[i * 4 + 3] = e + 128;
  }
  return o.toString('base64');
};
if (L.SHOW) fs.mkdirSync('js/stage', { recursive: true });
fs.writeFileSync(
  OUT,
  `// Generated by bake.mjs: baked diffuse light (RGBE, base64)\nexport const LM='${rgbe(E)}';\nexport const PR='${rgbe(P)}';\n`,
);
let s = 0,
  m = 0;
for (let i = 0; i < N; i++)
  if (valid[i]) {
    s += E[i * 3 + 1];
    m++;
  }
console.log('avg', s / m, 'size', fs.statSync(OUT).size);
