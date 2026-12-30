// Concrete columns with chipped corners and places where the concrete fell off the reinforcement.
// The boxes in level.js give the collision and the baked light, this is the surface that is seen.
import * as THREE from 'three';
import { boxes, faces, AW, AH } from '../level.js';
import { paint } from './materials.js';

// Where concrete is missing: number of the column, side of x and z (0 is the middle of a face), height,
// half of the size up and along the side, depth. Papers hang on 1 (-x), 3 (+z),
// 4 (+z), 7 (-x) and 8 (-z) between 1.3 and 2 m: keep the holes away from them.
const BROKEN = [
  [0, 1, 1, 1.25, 0.55, 0.2, 0.13],
  [0, -1, 1, 4.6, 0.3, 0.14, 0.1],
  [1, 1, -1, 2.9, 0.42, 0.2, 0.12],
  [2, 1, 1, 0.85, 0.32, 0.17, 0.12],
  [2, 0, 1, 3.3, 0.5, 0.17, 0.07],
  [3, -1, -1, 1.7, 0.75, 0.23, 0.14],
  [4, 1, -1, 1.05, 0.4, 0.18, 0.12],
  [5, 1, 1, 2.35, 0.6, 0.21, 0.13],
  [5, -1, -1, 0.7, 0.2, 0.13, 0.09],
  [6, -1, 1, 1.45, 0.5, 0.2, 0.13],
  [7, 1, -1, 3.6, 0.36, 0.18, 0.11],
  [8, -1, -1, 0.86, 0.4, 0.2, 0.14],
  [8, 0, -1, 4.4, 0.4, 0.15, 0.07],
];

const mod = (v) => v - Math.floor(v);
const rnd = (x, y, z) => mod(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
const ease = (t) => t * t * (3 - 2 * t);
const step = (a, b, v) => ease(Math.min(1, Math.max(0, (v - a) / (b - a))));
function noise(x, y, z) {
  const [i, j, k] = [x, y, z].map(Math.floor),
    [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  let s = 0;
  for (let n = 0; n < 8; n++) {
    const a = n & 1,
      b = (n >> 1) & 1,
      c = n >> 2;
    s += rnd(i + a, j + b, k + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  }
  return s;
}

// What happened to the point x, y, z of the undamaged surface, measured from the middle of the column:
// where it is now, how deep that is, and how much rust runs over it.
function broken(id, half, x, y, z) {
  const s = id * 13.7,
    sx = Math.sign(x) || 1,
    sz = Math.sign(z) || 1,
    n = noise(x * 9 + s, y * 7, z * 9) * 0.6 + noise(x * 23, y * 21 + s, z * 23) * 0.4,
    edge = 2 * half - Math.abs(x) - Math.abs(z);
  // edges are worn everywhere and chipped in places, more often low down
  let deep = 0.0025 * noise(x * 3, y * 1.3 + s, z * 3),
    rust = 0,
    cut = 0.007 + 0.008 * n; // how much of the edge is cut off, along the diagonal
  const chip = noise(sx * 5 + s, y * 3.1, sz * 7) + 0.18 * step(1.6, 0, y);
  cut += 0.055 * step(0.6, 0.78, chip + 0.25 * (n - 0.5));
  if (half < 0.3)
    for (const [c, bx, bz, h, up, wide, d] of BROKEN) {
      if (c !== id) continue;
      const side = Math.hypot(x - bx * half, z - bz * half),
        big = noise(x * 5 + h * 9, y * 3.4 + s, z * 5 + bx) - 0.5; // uneven outline
      if (bx && bz) {
        if (bx !== sx || bz !== sz) continue;
        const t = Math.abs(y - h) / up + 1.1 * (noise(h * 5, y * 4.3, s) - 0.5) + 0.3 * big;
        cut = Math.max(cut, d * 1.3 * step(1, 0.72, t) * (0.62 + 0.75 * noise(s, y * 5.3, h) + 0.9 * big + 0.4 * (n - 0.5)));
      } else deep = Math.max(deep, d * step(1, 0.8, Math.hypot((y - h) / up, side / wide) + 1.4 * big + 0.4 * (n - 0.5)) * (0.72 + 0.5 * n)); // prettier-ignore
      if (y < h) rust = Math.max(rust, step(wide * 1.1, wide * 0.3, side) * step(1.5, 0.1, h - y));
    }
  // a broken edge is a slanted plane, not an edge moved inwards
  const off = Math.max(0, cut - edge / Math.SQRT2) / Math.SQRT2,
    l = Math.max(Math.abs(x), Math.abs(z)) || 1,
    k = 1 - deep / l;
  return {
    x: x * k - sx * off,
    z: z * k - sz * off,
    deep: Math.max(deep, off > 0 && cut > 0.03 ? off + 0.012 : off),
    rust,
    slant: off > 0 ? 1 : 0,
  };
}

// Is concrete missing here? Bullet marks would hang in the air.
export function hollowAt(box, p) {
  const x = p.x - (box.a[0] + box.b[0]) / 2,
    z = p.z - (box.a[2] + box.b[2]) / 2;
  return broken(box.skin - 1, (box.b[0] - box.a[0]) / 2, x, p.y, z).deep > 0.02;
}

const ACROSS = [-1, -0.97, -0.9, -0.8, -0.68, -0.54, -0.38, -0.2, 0, 0.2, 0.38, 0.54, 0.68, 0.8, 0.9, 0.97, 1];

// geometry for the wall shader: the normal of the face for the baked light, the real one in aS
export function columnGeometry() {
  const G = { position: [], normal: [], aS: [], aD: [], aCol: [], aLm: [], aF: [], aK: [] },
    index = [];
  boxes.forEach((b, i) => {
    if (!b.skin) return;
    const id = b.skin - 1,
      half = (b.b[0] - b.a[0]) / 2,
      cx = (b.a[0] + b.b[0]) / 2,
      cz = (b.a[2] + b.b[2]) / 2,
      plinth = half > 0.3,
      y0 = plinth ? 0 : 0.49,
      top = b.b[1],
      rows = Math.round((top - y0) / 0.032);
    const at = (x, y, z) => {
      const q = broken(id, half, x, y, z),
        drop = plinth && y > top - 1e-4 ? q.deep * 0.4 : 0;
      return [q.x, y - drop, q.z, q.deep, q.rust, q.slant];
    };
    const grid = (f, ax, nu, nv, place) => {
      const base = G.position.length / 3,
        s = f.s;
      const P = [];
      for (let v = 0; v <= nv; v++) for (let u = 0; u <= nu; u++) P.push(place(u, v));
      const e = 0.012;
      P.forEach(({ x, y, z }) => {
        const p = at(x, y, z);
        // the real normal from two neighbours on the undamaged surface
        const n = new THREE.Vector3(),
          A = new THREE.Vector3(...p),
          near = (dx, dy, dz) => {
            const c = (w) => Math.min(half, Math.max(-half, w));
            return new THREE.Vector3(...at(c(x + dx), Math.min(top, Math.max(y0, y + dy)), c(z + dz)));
          };
        const t = ax === 1 ? [near(e, 0, 0).sub(near(-e, 0, 0)), near(0, 0, -e).sub(near(0, 0, e))] : ax === 0 ? [near(0, 0, -e * s).sub(near(0, 0, e * s)), near(0, e, 0).sub(near(0, -e, 0))] : [near(e * s, 0, 0).sub(near(-e * s, 0, 0)), near(0, e, 0).sub(near(0, -e, 0))]; // prettier-ignore
        n.crossVectors(t[0], t[1]).normalize();
        // rounded edge: towards the corner the normal turns to the diagonal
        if (ax !== 1) {
          const o = ax === 0 ? z : x,
            k = p[3] > 0.012 ? 0 : step(half * 0.9, half, Math.abs(o)) * 0.7;
          n.setComponent(2 - ax, n.getComponent(2 - ax) + Math.sign(o) * k);
          n.normalize();
        }
        const w = [A.x + cx, A.y, A.z + cz],
          flat = [x + cx, y, z + cz],
          fn = [0, 0, 0];
        fn[ax] = s;
        const q = (flat[f.u] - b.a[f.u]) / f.w,
          r = (flat[f.v] - b.a[f.v]) / f.h,
          o = ax === 2 ? 0 : 2;
        G.position.push(...w);
        G.normal.push(...fn);
        G.aS.push(n.x, n.y, n.z);
        G.aD.push(p[3], p[4], p[5]);
        G.aCol.push(...b.col);
        G.aLm.push((f.x + 0.5 + q * (f.nu - 1)) / AW, (f.y + 0.5 + r * (f.nv - 1)) / AH);
        G.aF.push(flat[o] - b.a[o], y, b.b[o] - b.a[o], b.b[1]);
        G.aK.push(b.kind, mod(id * 0.618));
      });
      for (let v = 0; v < nv; v++)
        for (let u = 0; u < nu; u++) {
          const a = base + v * (nu + 1) + u,
            c = a + nu + 1;
          index.push(a, a + 1, c, a + 1, c + 1, c);
        }
    };
    const N = ACROSS.length - 1;
    for (const f of faces) {
      if (f.i !== i || (f.ax === 1 && !(plinth && f.s > 0))) continue;
      const s = f.s;
      if (f.ax === 1) grid(f, 1, N, N, (u, v) => ({ x: ACROSS[u] * half, y: top, z: -ACROSS[v] * half }));
      else if (f.ax === 0)
        grid(f, 0, N, rows, (u, v) => ({ x: s * half, y: y0 + ((top - y0) * v) / rows, z: -s * ACROSS[u] * half })); // prettier-ignore
      else grid(f, 2, N, rows, (u, v) => ({ x: s * ACROSS[u] * half, y: y0 + ((top - y0) * v) / rows, z: s * half }));
    }
  });
  const g = new THREE.BufferGeometry(),
    size = { aLm: 2, aF: 4, aK: 2 };
  for (const k in G) g.setAttribute(k, new THREE.Float32BufferAttribute(G[k], size[k] ?? 3));
  g.setIndex(index);
  return g;
}

// rusty bars in the broken places, for merge()
export function reinforcement() {
  const out = [],
    Q = new THREE.Quaternion(),
    M = new THREE.Matrix4(),
    ONE = new THREE.Vector3(1, 1, 1);
  const bar = (a, b, r) => {
    const d = b.clone().sub(a),
      g = new THREE.CylinderGeometry(r, r, d.length(), 7);
    M.compose(a.clone().add(b).multiplyScalar(0.5), Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), ONE); // prettier-ignore
    out.push(paint(g.applyMatrix4(M), new THREE.Color().setRGB(0.13, 0.057, 0.029), 0.95, 0));
  };
  for (const [id, sx, sz, h, up] of BROKEN) {
    const b = boxes.find((q) => q.skin === id + 1 && q.b[0] - q.a[0] < 0.6);
    if (!b) continue;
    const cx = (b.a[0] + b.b[0]) / 2,
      cz = (b.a[2] + b.b[2]) / 2,
      R = 0.275 - 0.047;
    const V = (x, y, z) => new THREE.Vector3(cx + x, y, cz + z);
    // upright bars, pushed out a little by the rust; on a face there are two of them
    const list = sx && sz ? [[sx * R, sz * R]] : sx ? [[sx * R, -0.09], [sx * R, 0.08]] : [[-0.09, sz * R], [0.08, sz * R]]; // prettier-ignore
    for (const [x, z] of list) {
      let last = null;
      for (let i = 0; i <= 8; i++) {
        const t = i / 8,
          k = 1 + 0.045 * Math.sin(t * Math.PI) * (0.4 + rnd(id, x * 9, 3)),
          p = V(x * k, h + (t * 2 - 1) * up * 1.3, z * k);
        if (last) bar(last, p, 0.0105);
        last = p;
      }
    }
    // thin hoops around them
    for (let y = Math.ceil((h - up) / 0.19) * 0.19; y < h + up; y += 0.19 + 0.14 * rnd(y, id, 7)) {
      if (rnd(id, y, 5) < 0.25) continue; // rusted away
      const q = R + 0.012,
        w = (y1) => y1 + 0.012 * (rnd(y1, id, 1) - 0.5);
      if (sx) bar(V(sx * q, w(y), sz ? sz * (q - 0.3) : -0.2), V(sx * q, y, sz ? sz * q : 0.2), 0.0042);
      if (sz) bar(V(sx ? sx * (q - 0.3) : -0.2, w(y), sz * q), V(sx ? sx * q : 0.2, y, sz * q), 0.0042);
    }
  }
  return out;
}
