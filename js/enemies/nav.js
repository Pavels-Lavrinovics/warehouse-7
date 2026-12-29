// Navigation grid, A* path finding, cover cells
import { boxes, ray, ROOM, PLAYER_START } from '../level.js';
import { clamp, lerp } from '../util.js';

const CS = 0.4,
  GX = Math.round((2 * ROOM.x) / CS),
  GZ = Math.round((2 * ROOM.z) / CS);
export const grid = new Uint8Array(GX * GZ),
  cx = (i) => -ROOM.x + ((i % GX) + 0.5) * CS,
  cz = (i) => -ROOM.z + (((i / GX) | 0) + 0.5) * CS,
  cell = (x, z) => clamp(((x + ROOM.x) / CS) | 0, 0, GX - 1) + clamp(((z + ROOM.z) / CS) | 0, 0, GZ - 1) * GX;
{
  const free = new Uint8Array(GX * GZ);
  for (let i = 0; i < free.length; i++) {
    const x = cx(i),
      z = cz(i);
    free[i] = boxes.every((b) => {
      if (b.b[1] < 0.33 || b.a[1] > 1.75) return true;
      const dx = x - clamp(x, b.a[0], b.b[0]),
        dz = z - clamp(z, b.a[2], b.b[2]);
      return dx * dx + dz * dz > 0.33 ** 2;
    })
      ? 1
      : 0;
  }
  const st = [cell(PLAYER_START.x, PLAYER_START.z)]; // only cells reachable from here
  grid[st[0]] = 1;
  while (st.length) {
    const i = st.pop(),
      x = i % GX;
    for (const [n, ok] of [
      [i + 1, x < GX - 1],
      [i - 1, x > 0],
      [i + GX, i + GX < free.length],
      [i - GX, i >= GX],
    ])
      if (ok && free[n] && !grid[n]) {
        grid[n] = 1;
        st.push(n);
      }
  }
}
export const reachable = () => grid.reduce((a, b) => a + b, 0) / grid.length;
export function nearest(x, z) {
  const c = cell(x, z);
  if (grid[c]) return c;
  let b = -1,
    d = 1e9;
  for (let i = 0; i < grid.length; i++)
    if (grid[i]) {
      const q = (cx(i) - x) ** 2 + (cz(i) - z) ** 2;
      if (q < d) {
        d = q;
        b = i;
      }
    }
  return b;
}
const walkLine = (ax, az, bx, bz) => {
  const L = Math.hypot(bx - ax, bz - az),
    n = Math.ceil(L / 0.2);
  for (let i = 1; i < n; i++) if (!grid[cell(lerp(ax, bx, i / n), lerp(az, bz, i / n))]) return false;
  return true;
};
const gs = new Float32Array(GX * GZ),
  from = new Int32Array(GX * GZ),
  stamp = new Uint32Array(GX * GZ);
let run = 0;
export function findPath(ax, az, bx, bz) {
  const s = nearest(ax, az),
    e = nearest(bx, bz);
  run++;
  const H = [],
    F = [];
  const hh = (i) => {
    const dx = Math.abs((i % GX) - (e % GX)),
      dz = Math.abs(((i / GX) | 0) - ((e / GX) | 0));
    return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
  };
  const push = (i, f) => {
    let k = H.length;
    H.push(i);
    F.push(f);
    while (k) {
      const p = (k - 1) >> 1;
      if (F[p] <= f) break;
      H[k] = H[p];
      F[k] = F[p];
      k = p;
    }
    H[k] = i;
    F[k] = f;
  };
  const pop = () => {
    const r = H[0],
      i = H.pop(),
      f = F.pop(),
      n = H.length;
    if (n) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && F[c + 1] < F[c]) c++;
        if (F[c] >= f) break;
        H[k] = H[c];
        F[k] = F[c];
        k = c;
      }
      H[k] = i;
      F[k] = f;
    }
    return r;
  };
  gs[s] = 0;
  stamp[s] = run;
  from[s] = -1;
  push(s, hh(s));
  let ok = false,
    it = 0;
  while (H.length && it++ < 9000) {
    const i = pop();
    if (i === e) {
      ok = true;
      break;
    }
    const x = i % GX,
      z = (i / GX) | 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const X = x + dx,
          Z = z + dz;
        if (X < 0 || Z < 0 || X >= GX || Z >= GZ) continue;
        const n = Z * GX + X;
        if (!grid[n] || (dx && dz && (!grid[z * GX + X] || !grid[Z * GX + x]))) continue;
        const g = gs[i] + (dx && dz ? 1.414 : 1);
        if (stamp[n] === run && g >= gs[n]) continue;
        stamp[n] = run;
        gs[n] = g;
        from[n] = i;
        push(n, g + hh(n));
      }
  }
  if (!ok) return null;
  const p = [];
  for (let i = e; i >= 0; i = from[i]) p.push([cx(i), cz(i)]);
  p.reverse();
  const o = [];
  let a = 0;
  while (a < p.length - 1) {
    let b = p.length - 1;
    while (b > a + 1 && !walkLine(...p[a], ...p[b])) b--;
    o.push(p[b]);
    a = b;
  }
  return o.length ? o : [p[0]];
}
// is there a free line between two points
export const clear = (a, b) => {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z,
    L = Math.hypot(x, y, z);
  return L < 0.05 || !ray(a.x, a.y, a.z, x / L, y / L, z / L, L, true);
};
// cells next to something at least waist-high
export const covers = [];
for (let i = 0; i < grid.length; i++)
  if (grid[i]) {
    const x = cx(i),
      z = cz(i);
    for (let k = 0; k < 4; k++)
      if (ray(x, 0.75, z, [1, 0, -1, 0][k], 0, [0, 1, 0, -1][k], 0.75)) {
        covers.push(i);
        break;
      }
  }
