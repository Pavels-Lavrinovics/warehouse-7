// Verlet ragdoll of fallen enemies
import { boxes } from '../level.js';
import { V, lerp } from '../util.js';
import { J } from './model.js';

// joint pairs that keep their distance
const BONES = [
  [J.P, J.C],
  [J.C, J.H],
  [J.SL, J.SR],
  [J.C, J.SL],
  [J.C, J.SR],
  [J.P, J.SL],
  [J.P, J.SR],
  [J.H, J.SL],
  [J.H, J.SR],
  [J.JL, J.JR],
  [J.P, J.JL],
  [J.P, J.JR],
  [J.C, J.JL],
  [J.C, J.JR],
  [J.SL, J.EL],
  [J.EL, J.HL],
  [J.SR, J.ER],
  [J.ER, J.HR],
  [J.JL, J.KL],
  [J.KL, J.FL],
  [J.JR, J.KR],
  [J.KR, J.FR],
  [J.SL, J.JR],
  [J.SR, J.JL],
];
// joint pairs that must not get closer than this
const MIND = [
    [J.HL, J.SL, 0.2],
    [J.HR, J.SR, 0.2],
    [J.FL, J.JL, 0.38],
    [J.FR, J.JR, 0.38],
    [J.KL, J.KR, 0.15],
    [J.FL, J.FR, 0.14],
    [J.KL, J.C, 0.42],
    [J.KR, J.C, 0.42],
    [J.HL, J.C, 0.2],
    [J.HR, J.C, 0.2],
  ],
  RAD = [0.12, 0.13, 0.1, 0.08, 0.08, 0.05, 0.05, 0.045, 0.045, 0.1, 0.1, 0.06, 0.06, 0.055, 0.055];
const _x = V();

export function startRagdoll(e) {
  e.pr = e.j.map((q) => q.clone().addScaledVector(e.vel, -1 / 90));
  e.len = BONES.map(([a, b]) => e.j[a].distanceTo(e.j[b]));
  e.sleep = 0;
  e.dT = 0;
}
// a bullet hits a fallen body
export function pushRagdoll(e, d, p, part) {
  let b = 0,
    m = 1e9;
  e.j.forEach((q, i) => {
    const s = q.distanceToSquared(p);
    if (s < m) {
      m = s;
      b = i;
    }
  });
  e.pr[b].addScaledVector(d, -0.055 * (part === 'head' ? 0.8 : 1));
  e.pr[J.C].addScaledVector(d, -0.012);
  e.sleep = 0;
}
export function stepRagdoll(e, dt) {
  if (e.sleep > 0.6 || (e.dT += dt) > 9) return;
  const n = 2,
    h = dt / n;
  let mv = 0;
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < 15; i++) {
      const p = e.j[i],
        q = e.pr[i],
        vx = (p.x - q.x) * 0.994,
        vy = (p.y - q.y) * 0.994,
        vz = (p.z - q.z) * 0.994;
      q.copy(p);
      p.x += vx;
      p.y += vy - 9.81 * h * h;
      p.z += vz;
      mv = Math.max(mv, Math.abs(vx) + Math.abs(vy) + Math.abs(vz));
    }
    for (let it = 0; it < 7; it++) {
      BONES.forEach(([a, b], i) => {
        const A = e.j[a],
          B = e.j[b],
          d = _x.copy(B).sub(A),
          L = d.length() || 1e-5;
        d.multiplyScalar(((L - e.len[i]) / L) * 0.5);
        A.add(d);
        B.sub(d);
      });
      for (const [a, b, m] of MIND) {
        const A = e.j[a],
          B = e.j[b],
          d = _x.copy(B).sub(A),
          L = d.length() || 1e-5;
        if (L < m) {
          d.multiplyScalar(((L - m) / L) * 0.3);
          A.add(d);
          B.sub(d);
        }
      }
      for (let i = 0; i < 15; i++) {
        const p = e.j[i],
          q = e.pr[i],
          r = RAD[i];
        if (p.y < r) {
          p.y = r;
          q.x = lerp(q.x, p.x, 0.22);
          q.z = lerp(q.z, p.z, 0.22);
        }
        if (it === 6 || it === 3)
          for (const b of boxes) {
            const a = b.a,
              c = b.b;
            if (
              c[1] <= 0.01 ||
              p.x < a[0] - r ||
              p.x > c[0] + r ||
              p.y < a[1] - r ||
              p.y > c[1] + r ||
              p.z < a[2] - r ||
              p.z > c[2] + r
            )
              continue;
            const o = [p.x - a[0] + r, c[0] + r - p.x, p.y - a[1] + r, c[1] + r - p.y, p.z - a[2] + r, c[2] + r - p.z],
              k = o.indexOf(Math.min(...o));
            if (k === 0) p.x = a[0] - r;
            else if (k === 1) p.x = c[0] + r;
            else if (k === 2) p.y = a[1] - r;
            else if (k === 3) {
              p.y = c[1] + r;
              q.x = lerp(q.x, p.x, 0.3);
              q.z = lerp(q.z, p.z, 0.3);
            } else if (k === 4) p.z = a[2] - r;
            else p.z = c[2] + r;
          }
      }
    }
  }
  e.sleep = mv < 0.0016 ? e.sleep + dt : 0;
}
