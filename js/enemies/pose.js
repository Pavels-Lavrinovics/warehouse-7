// Places the joints of living enemies and draws all bodies from their joints
import * as THREE from 'three';
import { V, clamp, lerp, smooth } from '../util.js';
import { UA, FA, TH, SH } from './model.js';

export const MAX = 9; // enemies the instanced meshes have room for
const _x = V(),
  _y = V(),
  _z = V(),
  _M = new THREE.Matrix4(),
  HID = new THREE.Matrix4().makeScale(0, 0, 0);
const basis = (o, a, b, f) => {
  _y.copy(a).sub(b).normalize();
  _z.copy(f).negate();
  _x.crossVectors(_y, _z);
  if (_x.lengthSq() < 1e-5) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y);
  return o.makeBasis(_x, _y, _z).setPosition(a);
};
function ik(a, t, l1, l2, hint, mid) {
  const d = t.clone().sub(a);
  let L = d.length();
  const m = l1 + l2 - 0.004;
  if (L > m) {
    t.copy(a).addScaledVector(d, m / L);
    L = m;
  }
  d.divideScalar(L || 1);
  const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1),
    h = hint.clone().addScaledVector(d, -hint.dot(d)).normalize();
  return mid
    .copy(a)
    .addScaledVector(d, l1 * c)
    .addScaledVector(h, l1 * Math.sqrt(1 - c * c));
}

function joints(squad, e, dt) {
  const j = e.j,
    v = Math.hypot(e.vel.x, e.vel.z),
    c = e.cr,
    f = V(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)),
    r = V(-f.z, 0, f.x),
    t = squad.G.player.time + e.id * 3,
    k = Math.min(1, v / 1.2);
  e.flinch.multiplyScalar(Math.exp(-6 * dt));
  e.rec = Math.max(0, e.rec - dt * 11);
  const A = (o, x, y, z) => o.set(e.pos.x + r.x * x + f.x * z, y, e.pos.z + r.z * x + f.z * z),
    py = lerp(0.93, 0.5, c) - Math.abs(Math.cos(e.ph)) * 0.035 * k + 0.01 * Math.sin(t * 1.6);
  A(j[0], Math.sin(e.ph) * 0.02 * k, py, -0.02 - c * 0.08);
  const ln = lerp(0.03, 0.13, e.up) + v * 0.025 + c * 0.1;
  A(j[1], 0, py + 0.53 - c * 0.03, ln).add(e.flinch);
  A(j[2], 0, py + 0.715 - c * 0.03, ln + 0.045 + e.up * 0.03).addScaledVector(e.flinch, 1.5);
  const tw = Math.sin(e.ph) * 0.03 * k + e.up * 0.06;
  A(j[3], -0.185, py + 0.475 - c * 0.03, ln + tw).add(e.flinch);
  A(j[4], 0.185, py + 0.475 - c * 0.03, ln - tw).add(e.flinch);
  A(j[9], -0.095, py - 0.02, -c * 0.08);
  A(j[10], 0.095, py - 0.02, -c * 0.08);
  const dir = v > 0.1 ? V(e.vel.x / v, 0, e.vel.z / v) : f;
  for (const s of [0, 1]) {
    const q = (((e.ph / 6.2832 + s * 0.5) % 1) + 1) % 1,
      L = Math.min(0.42, v * 0.21),
      z = q < 0.5 ? lerp(L, -L, q * 2) : lerp(-L, L, smooth(q * 2 - 1)),
      h = q < 0.5 ? 0 : Math.sin((q * 2 - 1) * Math.PI) * (0.07 + v * 0.045);
    const F = A(
      j[13 + s],
      s ? 0.12 : -0.12,
      0.085 + h * k,
      lerp(s ? -0.1 : 0.12, 0, k) + c * (s ? -0.28 : 0.16) * (1 - k),
    );
    F.addScaledVector(dir, z * k);
    ik(j[9 + s], F, TH, SH, f.clone().addScaledVector(r, (s ? 0.2 : -0.2) * (1 + c)), j[11 + s]);
  }
  // rifle: lowered or shouldered
  const u = smooth(e.up),
    P = lerp(-0.75, e.aimP, u) + e.rec * 0.035 + Math.sin(t * 1.3) * 0.006 + (e.rel > 0 ? 0.35 : 0),
    Y = e.yaw + lerp(0.75, 0, u) + Math.sin(t * 0.9) * 0.008;
  e.gq = (e.gq || new THREE.Quaternion()).setFromEuler(new THREE.Euler(P, Y, e.rel > 0 ? -0.5 : 0, 'YXZ'));
  const g = A(V(), lerp(0.1, 0.1, u), py + lerp(0.2, 0.49, u) - c * 0.03, ln + lerp(0.24, 0.31, u) - e.rec * 0.025).add(
    e.flinch,
  );
  g.y += Math.sin(e.aimP) * 0.3 * u;
  e.gp = (e.gp || V()).copy(g);
  const G = (x, y, z) => V(x, y, z).applyQuaternion(e.gq).add(g);
  j[8].copy(G(0.01, -0.03, 0.02));
  let hl = G(-0.01, 0.01, -0.3);
  if (e.rel > 0) hl = G(-0.02, -0.12 - 0.1 * Math.abs(Math.sin(e.rel * 3)), -0.13);
  j[7].copy(hl);
  ik(j[4], j[8], UA, FA, V(0, -1, 0).addScaledVector(r, 0.6), j[6]);
  ik(j[3], j[7], UA, FA, V(0, -1, 0).addScaledVector(r, -0.45), j[5]);
}
export function pose(squad, dt) {
  const M = squad.mesh;
  let b = 0;
  const Bl = (p, w, l, y) => {
    _M.compose(V(p.x, 0.012, p.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), y || 0), V(w, 1, l));
    squad.blob.setMatrixAt(b++, _M);
  };
  for (let i = 0; i < MAX; i++) {
    const e = squad.list[i];
    if (!e) {
      for (const k in M) for (let q = 0; q < M[k].count / MAX; q++) M[k].setMatrixAt((i * M[k].count) / MAX + q, HID);
      continue;
    }
    if (e.alive) joints(squad, e, dt);
    const j = e.j,
      R = j[4].clone().sub(j[3]),
      U = j[1].clone().sub(j[0]),
      f = V().crossVectors(U, R).normalize();
    const S = (k, n, a, c, h) => M[k].setMatrixAt(n, basis(_M, a, c, h || f));
    S('torso', i, j[1], j[0]);
    const hf = e.alive
      ? V(-Math.sin(e.yaw) * Math.cos(e.aimP), Math.sin(e.aimP), -Math.cos(e.yaw) * Math.cos(e.aimP))
      : f;
    S('head', i, j[2], e.alive ? j[2].clone().add(V(-hf.x * 0.15, -1, -hf.z * 0.15)) : j[1], hf);
    S('hips', i, j[0], j[0].clone().sub(U));
    for (const s of [0, 1]) {
      const n = i * 2 + s;
      S('uarm', n, j[3 + s], j[5 + s]);
      S('farm', n, j[5 + s], j[7 + s]);
      S('thigh', n, j[9 + s], j[11 + s]);
      S('shin', n, j[11 + s], j[13 + s]);
      const sh = j[11 + s]
        .clone()
        .sub(j[13 + s])
        .normalize();
      if (e.alive) {
        const fw = V(-Math.sin(e.yaw + (s ? -0.18 : 0.18)), 0, -Math.cos(e.yaw + (s ? -0.18 : 0.18)));
        S('foot', n, j[13 + s], j[13 + s].clone().add(V(0, -1, 0).addScaledVector(sh, -0.25)), fw);
      } else S('foot', n, j[13 + s], j[13 + s].clone().sub(sh));
    }
    if (e.alive) {
      _M.compose(e.gp, e.gq, V(1, 1, 1));
      M.ak.setMatrixAt(i, _M);
      Bl(j[13], 0.5, 0.6);
      Bl(j[14], 0.5, 0.6);
      Bl(e.pos, 1.3, 1.3);
    } else {
      M.ak.setMatrixAt(i, HID);
      const y = Math.atan2(U.x, U.z),
        k = clamp(1.3 - j[0].y, 0.2, 1);
      Bl(j[0].clone().add(j[1]).multiplyScalar(0.5), 0.9 * k, 1.35 * k, y);
      Bl(j[11].clone().add(j[12]).multiplyScalar(0.5), 0.8 * k, 0.9 * k, y);
    }
  }
  for (const k in M) M[k].instanceMatrix.needsUpdate = true;
  squad.blob.count = b;
  squad.blob.instanceMatrix.needsUpdate = true;
}
