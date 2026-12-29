// Enemies: bone-driven bodies, navigation, behaviour, ragdoll physics
import * as THREE from 'three';
import { dynMat, paint, merge } from './render/materials.js';
import { boxes, ray, hit, ROOM } from './level.js';
import { collide } from './player.js';
import { V, clamp, lerp, damp, rand, smooth, wrap } from './util.js';

// ---------- navigation ----------
const CS = 0.4,
  GX = 100,
  GZ = 70,
  grid = new Uint8Array(GX * GZ),
  cx = (i) => -20 + ((i % GX) + 0.5) * CS,
  cz = (i) => -14 + (((i / GX) | 0) + 0.5) * CS,
  cell = (x, z) => clamp(((x + 20) / CS) | 0, 0, GX - 1) + clamp(((z + 14) / CS) | 0, 0, GZ - 1) * GX;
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
  const st = [cell(-17.6, 12.2)];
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
function nearest(x, z) {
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
const clear = (a, b) => {
  const x = b.x - a.x,
    y = b.y - a.y,
    z = b.z - a.z,
    L = Math.hypot(x, y, z);
  return L < 0.05 || !ray(a.x, a.y, a.z, x / L, y / L, z / L, L, true);
};
const covers = [];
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

// ---------- body ----------
const J = { P: 0, C: 1, H: 2, SL: 3, SR: 4, EL: 5, ER: 6, HL: 7, HR: 8, JL: 9, JR: 10, KL: 11, KR: 12, FL: 13, FR: 14 };
const UA = 0.29,
  FA = 0.27,
  TH = 0.43,
  SH = 0.42;
const lathe = (pts, n, sx, sz, col, r = 0.93) => {
  const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], -p[1])).reverse(), n);
  g.rotateY(Math.PI / n);
  g.scale(sx, 1, sz);
  return paint(g, col, r, 0);
};
const bx = (w, h, d, x, y, z, c, r = 0.85, m = 0, rx = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx);
  g.translate(x, y, z);
  return paint(g, c, r, m);
};
const SKIN = 0xa07860,
  CL = 0xb0b0b0,
  RIG = 0x4a4836,
  BOOT = 0x26221e;
const GEO = {
  torso: () =>
    merge([
      lathe(
        [
          [0.05, -0.05],
          [0.075, -0.02],
          [0.15, 0.02],
          [0.195, 0.07],
          [0.2, 0.18],
          [0.182, 0.32],
          [0.17, 0.42],
          [0.188, 0.56],
          [0.17, 0.575],
        ],
        10,
        1,
        0.66,
        CL,
      ),
      bx(0.3, 0.2, 0.05, 0, -0.3, -0.125, RIG),
      ...[-0.095, 0, 0.095].map((x) => bx(0.075, 0.15, 0.045, x, -0.32, -0.165, 0x55513c)),
      bx(0.045, 0.3, 0.03, -0.1, -0.1, -0.115, RIG),
      bx(0.045, 0.3, 0.03, 0.1, -0.1, -0.115, RIG),
      bx(0.22, 0.16, 0.07, 0, -0.03, 0.11, CL, 0.95, 0, 0.3),
      bx(0.3, 0.05, 0.23, 0, -0.42, 0, 0x2b2924),
    ]),
  head: () => {
    const g = new THREE.SphereGeometry(0.105, 10, 8);
    g.scale(0.86, 1.2, 1);
    const h = paint(g, 0x1f2022, 0.96, 0);
    return merge([
      h,
      bx(0.115, 0.034, 0.03, 0, 0.018, -0.085, SKIN, 0.6),
      bx(0.03, 0.01, 0.012, -0.027, 0.02, -0.098, 0x120f0d, 0.3),
      bx(0.03, 0.01, 0.012, 0.027, 0.02, -0.098, 0x120f0d, 0.3),
      bx(0.035, 0.045, 0.025, 0, -0.015, -0.1, 0x1f2022, 0.96),
      lathe(
        [
          [0.055, 0.07],
          [0.06, 0.2],
        ],
        8,
        1,
        1,
        0x1f2022,
      ),
    ]);
  },
  uarm: () =>
    lathe(
      [
        [0.02, -0.04],
        [0.066, -0.01],
        [0.07, 0.06],
        [0.06, 0.2],
        [0.055, 0.3],
        [0.02, 0.32],
      ],
      8,
      1,
      1,
      CL,
    ),
  farm: () =>
    merge([
      lathe(
        [
          [0.02, -0.03],
          [0.055, 0],
          [0.054, 0.08],
          [0.045, 0.2],
          [0.047, 0.225],
          [0.035, 0.23],
        ],
        8,
        1,
        1,
        CL,
      ),
      bx(0.05, 0.09, 0.075, 0, -0.27, 0, 0x2a2724),
      bx(0.05, 0.06, 0.06, 0, -0.32, -0.02, 0x2a2724),
    ]),
  thigh: () =>
    lathe(
      [
        [0.03, -0.08],
        [0.1, -0.05],
        [0.102, 0.06],
        [0.085, 0.25],
        [0.07, 0.42],
        [0.03, 0.45],
      ],
      8,
      1,
      1,
      CL,
    ),
  shin: () =>
    lathe(
      [
        [0.03, -0.03],
        [0.068, 0],
        [0.072, 0.1],
        [0.062, 0.25],
        [0.064, 0.36],
        [0.05, 0.38],
      ],
      8,
      1,
      1,
      CL,
    ),
  foot: () =>
    merge([
      bx(0.095, 0.09, 0.15, 0, 0.0, 0, BOOT, 0.6),
      bx(0.09, 0.06, 0.14, 0, -0.02, -0.12, BOOT, 0.6),
      bx(0.1, 0.02, 0.29, 0, -0.055, -0.05, 0x0e0d0c, 0.9),
    ]),
  hips: () =>
    lathe(
      [
        [0.02, -0.14],
        [0.15, -0.12],
        [0.17, 0],
        [0.155, 0.1],
        [0.05, 0.13],
      ],
      10,
      1,
      0.72,
      CL,
    ),
  ak: () => {
    const S = 0x26262a,
      W = 0x5a321b,
      c = (r, a, b, y, col = S) => {
        const g = new THREE.CylinderGeometry(r, r, a - b, 8);
        g.rotateX(Math.PI / 2);
        g.translate(0, y, (a + b) / 2);
        return paint(g, col, 0.45, 0.9);
      };
    return merge([
      bx(0.034, 0.06, 0.27, 0, 0.03, -0.08, S, 0.5, 0.9),
      bx(0.028, 0.02, 0.24, 0, 0.066, -0.07, S, 0.5, 0.9),
      bx(0.034, 0.035, 0.17, 0, 0.03, -0.3, W, 0.6),
      bx(0.028, 0.025, 0.13, 0, 0.066, -0.28, W, 0.6),
      bx(0.03, 0.09, 0.035, 0, -0.035, 0.0, 0x1a1512, 0.7, 0, -0.3),
      bx(0.032, 0.075, 0.22, 0, 0.0, 0.17, W, 0.6, 0, 0.16),
      c(0.0085, -0.36, -0.6, 0.035),
      c(0.007, -0.34, -0.46, 0.066),
      c(0.012, -0.6, -0.64, 0.035),
      bx(0.006, 0.045, 0.012, 0, 0.07, -0.55, S, 0.5, 0.9),
      bx(0.026, 0.09, 0.062, 0, -0.035, -0.135, 0x5b3a22, 0.5, 0.1, 0.25),
      bx(0.026, 0.1, 0.06, 0, -0.115, -0.165, 0x5b3a22, 0.5, 0.1, 0.5),
    ]);
  },
};
const MAX = 9,
  _x = V(),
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

const SPAWN = [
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
export class Squad {
  constructor(scene, G) {
    this.G = G;
    this.mesh = {};
    const mk = (k, n) => {
      const m = new THREE.InstancedMesh(GEO[k](), dynMat({ side: THREE.DoubleSide }), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      scene.add(m);
      return m;
    };
    for (const [k, n] of [
      ['torso', 1],
      ['head', 1],
      ['uarm', 2],
      ['farm', 2],
      ['thigh', 2],
      ['shin', 2],
      ['foot', 2],
      ['hips', 1],
      ['ak', 1],
    ])
      this.mesh[k] = mk(k, MAX * n);
    for (const k of ['torso', 'uarm', 'farm', 'thigh', 'shin', 'hips'])
      for (let i = 0; i < this.mesh[k].count; i++) this.mesh[k].setColorAt(i, new THREE.Color(1, 1, 1));
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    this.blob = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        vertexShader: `varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }`,
        fragmentShader: `varying vec2 u; void main(){ float r=length(u); gl_FragColor=vec4(0.,0.,0.,pow(max(0.,1.-r),1.5)*.75); }`,
      }),
      MAX * 3,
    );
    this.blob.frustumCulled = false;
    this.blob.renderOrder = 1;
    scene.add(this.blob);
    G.fx.rifles = G.fx.bits(scene, GEO.ak(), 12, 0.03);
    this.list = [];
    this.down = 0;
  }
  reset() {
    const s = SPAWN.map((p) => [Math.random(), p])
      .sort((a, b) => a[0] - b[0])
      .slice(0, 7)
      .map((p) => p[1]);
    this.list = s.map((p, i) => this.make(p, i));
    this.down = 0;
    this.known = null;
    const J1 = [0x3a3f3a, 0x4a4338, 0x2e343d, 0x50503f, 0x3d3d3f],
      P1 = [0x3a4252, 0x46433a, 0x2f3032, 0x4d4a3c],
      w = (c) => {
        const k = new THREE.Color(c),
          q = new THREE.Color(CL);
        return k.setRGB(k.r / q.r, k.g / q.g, k.b / q.b);
      };
    this.list.forEach((e, i) => {
      const a = w(J1[i % 5]),
        b = w(P1[(i * 3) % 4]);
      this.mesh.torso.setColorAt(i, a);
      this.mesh.hips.setColorAt(i, b);
      for (const q of [0, 1]) {
        this.mesh.uarm.setColorAt(i * 2 + q, a);
        this.mesh.farm.setColorAt(i * 2 + q, a);
        this.mesh.thigh.setColorAt(i * 2 + q, b);
        this.mesh.shin.setColorAt(i * 2 + q, b);
      }
    });
    for (const k in this.mesh) if (this.mesh[k].instanceColor) this.mesh[k].instanceColor.needsUpdate = true;
    this.pose(0.016);
  }
  make(p, id) {
    const c = nearest(...p);
    return {
      id,
      pos: V(cx(c), 0, cz(c)),
      home: [cx(c), cz(c)],
      yaw: rand(6.28),
      vel: V(),
      hp: 100,
      dmg: 36,
      alive: true,
      st: 'idle',
      det: 0,
      crouch: 0,
      cr: 0,
      up: 0,
      aimP: 0,
      ph: rand(6),
      path: null,
      wait: rand(1, 4),
      see: false,
      seeT: 9,
      last: null,
      react: 0,
      burst: 0,
      cd: 0,
      mag: 30,
      rel: 0,
      tgt: 0,
      sup: 0,
      flinch: V(),
      think: rand(0.5),
      role: Math.random() < 0.4 ? 'hunt' : 'hold',
      plan: null,
      planT: 0,
      j: Array.from({ length: 15 }, () => V()),
      pr: null,
      rec: 0,
      stepS: 0,
    };
  }
  eye(e) {
    return V(e.pos.x, lerp(1.62, 1.08, e.cr), e.pos.z);
  }
  hear(p, r) {
    for (const e of this.list)
      if (e.alive && e.st !== 'combat') {
        const d = Math.hypot(p.x - e.pos.x, p.z - e.pos.z);
        if (d < r) this.alert(e, p, r > 20 ? rand(1.2, 5) : rand(0.2, 0.7));
      }
  }
  alert(e, p, delay) {
    if (e.st === 'combat') return;
    const first = e.st === 'idle';
    e.st = 'alert';
    e.last = V(p.x + rand(-1, 1), 1.3, p.z + rand(-1, 1));
    if (first) {
      e.wait = delay;
      e.path = null;
    }
    e.calm = rand(12, 20);
  }
  nearMiss(p) {
    for (const e of this.list)
      if (e.alive) {
        const d = p.distanceTo(V(e.pos.x, 1.1, e.pos.z));
        if (d < 1.7) {
          e.sup = Math.min(2.2, e.sup + 0.7);
          this.alert(e, this.G.player.eye, 0.1);
        }
      }
  }
  // ---------- hits ----------
  hitTest(o, d, max) {
    let best = null;
    const S = (e, a, b, r, part) => {
      const u = b.clone().sub(a),
        w = o.clone().sub(a),
        uu = u.dot(u),
        ud = u.dot(d),
        wd = w.dot(d),
        wu = w.dot(u),
        D = uu - ud * ud;
      let s = D > 1e-6 ? clamp((wu - ud * wd) / D, 0, 1) : 0;
      const t = s * ud - wd;
      if (t < 0) return;
      const q = o.clone().addScaledVector(d, t).distanceTo(a.clone().addScaledVector(u, s));
      if (q < r) {
        const T = t - Math.sqrt(r * r - q * q);
        if (T > 0 && T < (best ? best.t : max)) best = { t: T, e, part };
      }
    };
    for (const e of this.list) {
      const j = e.j,
        c = V(e.pos.x, 1, e.pos.z);
      if (e.alive) {
        const w = c.sub(o),
          t = w.dot(d);
        if (t < -1 || w.lengthSq() - t * t > 1.7) continue;
      }
      S(e, j[2], j[2].clone().add(V(0, 0.01)), 0.125, 'head');
      S(e, j[0], j[1], 0.185, 'body');
      for (const [a, b, r] of [
        [3, 5, 0.07],
        [5, 7, 0.06],
        [4, 6, 0.07],
        [6, 8, 0.06],
        [9, 11, 0.095],
        [11, 13, 0.07],
        [10, 12, 0.095],
        [12, 14, 0.07],
      ])
        S(e, j[a], j[b], r, 'limb');
    }
    return best;
  }
  damage(h, d, p, k) {
    const { e, part } = h,
      { fx, audio } = this.G;
    fx.blood(p, d);
    audio.play('flesh', { pos: p, g: 1.1, wet: 0.2 });
    if (e.alive) {
      e.hp -= { head: 260, body: 56, limb: 30 }[part] * k;
      e.flinch.addScaledVector(d, 0.16);
      e.sup = 1.2;
      e.react = Math.max(e.react, rand(0.25, 0.5));
      e.burst = 0;
      if (e.hp <= 0) this.kill(e, d);
      else {
        this.spot(e, 0.2);
        e.plan = null;
      }
    }
    if (!e.alive && e.pr) {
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
  }
  kill(e, d) {
    e.alive = false;
    this.down++;
    e.pr = e.j.map((q) => q.clone().addScaledVector(e.vel, -1 / 90));
    e.len = BONES.map(([a, b]) => e.j[a].distanceTo(e.j[b]));
    e.sleep = 0;
    e.dT = 0;
    this.G.audio.play('fall', { pos: e.pos, g: 1.1, delay: 0.4 });
    const o = this.G.fx.bit(
      this.G.fx.rifles,
      e.gp,
      V(rand(-0.8, 0.8), 0.9, rand(-0.8, 0.8)).addScaledVector(d, 0.8),
      1,
      4,
    );
    o.q.copy(e.gq);
    o.flat = true;
    o.snd = 'magDrop';
    for (const q of this.list)
      if (q.alive && Math.hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z) < 9)
        this.alert(q, this.G.player.eye, rand(0.3, 1));
    if (this.down === this.list.length && this.G.player.alive) this.G.onClear();
  }
  ragdoll(e, dt) {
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
              const o = [
                  p.x - a[0] + r,
                  c[0] + r - p.x,
                  p.y - a[1] + r,
                  c[1] + r - p.y,
                  p.z - a[2] + r,
                  c[2] + r - p.z,
                ],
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
  // ---------- behaviour ----------
  spot(e, react) {
    const p = this.G.player;
    if (e.st !== 'combat') {
      e.st = 'combat';
      e.react = (react ?? rand(0.65, 1.15)) * this.G.dif.react;
      e.first = 2;
      e.tgt = 0;
      e.plan = null;
      e.path = null;
    }
    e.last = p.eye.clone();
    this.known = e.last;
    for (const q of this.list)
      if (q !== e && q.alive && q.st !== 'combat' && Math.hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z) < 13)
        this.alert(q, p.eye, rand(1, 3));
  }
  go(e, x, z, sp) {
    e.path = findPath(e.pos.x, e.pos.z, x, z);
    e.sp = sp;
  }
  sense(e, dt) {
    const p = this.G.player;
    e.see = false;
    if (!p.alive) return;
    const a = this.eye(e),
      d = a.distanceTo(p.eye);
    if (d > 34) return;
    const ang = Math.abs(wrap(Math.atan2(-(p.eye.x - a.x), -(p.eye.z - a.z)) - e.yaw));
    if (ang > (e.st === 'combat' ? 1.7 : e.st === 'alert' ? 1.25 : 1) && d > 1.8) return;
    if (!clear(a, p.eye) && !clear(a, V(p.pos.x, p.eye.y - 0.45, p.pos.z))) return;
    e.see = true;
    if (e.st !== 'combat') {
      e.det +=
        ((dt * 2.7) / (1 + d * 0.17)) *
        (p.crouch > 0.5 ? 0.55 : 1) *
        (e.st === 'alert' ? 1.7 : 1) *
        (this.G.gun.torch ? 1.6 : 1) *
        (d < 4 ? 3 : 1);
      if (e.det > 1) this.spot(e);
    }
  }
  cover(e) {
    // a spot that hides a crouched body but allows shooting when standing or side-stepping
    const T = e.last;
    let best = null,
      bs = 1e9;
    for (let k = 0; k < 90; k++) {
      const i = covers[(Math.random() * covers.length) | 0],
        x = cx(i),
        z = cz(i),
        d = Math.hypot(x - e.pos.x, z - e.pos.z),
        t = Math.hypot(x - T.x, z - T.z);
      if (
        d > 9 ||
        t < 4.5 ||
        t > 22 ||
        this.list.some(
          (q) => q !== e && q.alive && q.plan && q.plan.x !== undefined && Math.hypot(q.plan.x - x, q.plan.z - z) < 1.3,
        )
      )
        continue;
      if (clear(V(x, 0.95, z), T)) continue;
      let pk = null;
      if (clear(V(x, 1.55, z), T)) pk = { up: true };
      else {
        const nx = -(T.z - z) / t,
          nz = (T.x - x) / t;
        for (const s of [0.7, -0.7, 1, -1])
          if (grid[cell(x + nx * s, z + nz * s)] && clear(V(x + nx * s, 1.5, z + nz * s), T)) {
            pk = { x: x + nx * s, z: z + nz * s };
            break;
          }
      }
      if (!pk) continue;
      const s = d + Math.abs(t - 11) * 0.35 + (pk.up ? 0 : 1);
      if (s < bs) {
        bs = s;
        best = { x, z, pk };
      }
    }
    return best;
  }
  brain(e, dt) {
    const p = this.G.player;
    e.sup = Math.max(0, e.sup - dt);
    e.seeT = e.see ? 0 : e.seeT + dt;
    if (e.st !== 'combat' && !e.see) e.det = Math.max(0, e.det - dt * 0.35);
    let look = null,
      want = 0;
    const arrived = !e.path;
    if (!p.alive && e.st === 'combat') {
      e.st = 'idle';
      e.path = null;
      e.wait = 3;
    }
    if (e.st === 'idle') {
      e.up = damp(e.up, 0, 4, dt);
      if (arrived && (e.wait -= dt) < 0) {
        for (let k = 0; k < 12; k++) {
          const x = e.home[0] + rand(-5, 5),
            z = e.home[1] + rand(-5, 5);
          if (grid[cell(x, z)]) {
            this.go(e, x, z, 1.15);
            if (e.path && e.path.length < 5) break;
          }
        }
        e.wait = rand(2, 6);
        e.gl = rand(-1, 1);
      }
      if (arrived) look = e.ly ?? (e.ly = e.yaw);
      if (arrived && Math.random() < dt * 0.5) e.ly = e.yaw + rand(-1.3, 1.3);
      if (!arrived) e.ly = undefined;
    } else if (e.st === 'alert') {
      e.up = damp(e.up, 0.8, 5, dt);
      look = Math.atan2(-(e.last.x - e.pos.x), -(e.last.z - e.pos.z));
      if (e.wait > 0) e.wait -= dt;
      else if (arrived) {
        const d = Math.hypot(e.last.x - e.pos.x, e.last.z - e.pos.z);
        if (e.role === 'hunt' && d > 3 && !e.near) {
          this.go(e, e.last.x, e.last.z, 1.7);
          e.near = true;
        } else {
          look += Math.sin(this.G.time * 0.9 + e.id) * 0.8;
          want = e.role === 'hold' ? 1 : 0;
        }
      }
      if (!arrived) {
        look = null;
      }
      if ((e.calm -= dt) < 0) {
        e.st = 'idle';
        e.near = false;
        e.det = 0;
        e.wait = 1;
      }
    } else {
      // combat
      e.up = damp(e.up, 1, 9, dt);
      if (e.see) e.last.copy(p.eye);
      look = Math.atan2(-(e.last.x - e.pos.x), -(e.last.z - e.pos.z));
      e.react -= dt;
      e.planT -= dt;
      const P = e.plan;
      if (e.rel > 0) {
        want = 1;
        if ((e.rel -= dt) <= 0) e.mag = 30;
      }
      if (!P) {
        const c = this.cover(e);
        e.plan = c ? { ...c, s: 'run' } : { s: 'stand' };
        e.planT = c ? 5 : rand(1.2, 2.5);
        if (c) this.go(e, c.x, c.z, 3.7);
      } else if (P.s === 'run') {
        if (arrived || e.planT < 0) {
          P.s = 'hide';
          e.path = null;
          e.planT = rand(0.5, 1.5) + e.sup * 0.6;
        }
      } else if (P.s === 'hide') {
        want = 1;
        if (e.planT < 0 && e.sup < 0.4 && e.rel <= 0) {
          P.s = 'peek';
          e.planT = rand(1.8, 3.6);
          e.tgt = 0;
          e.react = rand(0.3, 0.6) * this.G.dif.react;
          if (!P.pk.up) this.go(e, P.pk.x, P.pk.z, 1.7);
        }
      } else if (P.s === 'peek') {
        if (e.sup > 0.9 || e.planT < 0) {
          P.n = (P.n || 0) + 1;
          if (e.seeT > 5) {
            e.plan = e.role === 'hunt' || Math.random() < 0.4 ? { s: 'push' } : { ...P, s: 'hide' };
            e.planT = 8;
            if (e.plan.s === 'push') this.go(e, e.last.x, e.last.z, 2.1);
          } else if (P.n > 2 && Math.random() < 0.6) e.plan = null;
          else {
            P.s = 'hide';
            e.planT = rand(0.7, 2.2);
            if (!P.pk.up) this.go(e, P.x, P.z, 2.4);
          }
        }
      } else if (P.s === 'push') {
        if (e.see) {
          e.planT = Math.min(e.planT, 1.2);
          e.path = null;
        }
        if (e.planT < 0 || (arrived && !e.see && (P.t = (P.t || 0) + dt) > 2)) {
          e.plan = null;
          if (e.seeT > 8) {
            e.st = 'alert';
            e.calm = 14;
            e.near = false;
            e.wait = 0;
            e.last.set(e.pos.x + rand(-7, 7), 1.3, e.pos.z + rand(-7, 7));
          }
        }
      } else if (e.planT < 0) e.plan = null;
      // firing
      const hiding = P && P.s === 'hide';
      e.cd -= dt;
      const face = Math.abs(wrap(look - e.yaw));
      e.tgt = e.see ? Math.min(1, e.tgt + dt * 0.42) : Math.max(0, e.tgt - dt);
      if (e.burst > 0 && e.cd <= 0) {
        this.fire(e);
        e.burst--;
        e.cd = e.burst ? 0.1 : rand(0.55, 1.25) + (e.sup > 0.3 ? 0.4 : 0);
      } else if (
        !e.burst &&
        e.cd <= 0 &&
        e.react <= 0 &&
        !hiding &&
        e.rel <= 0 &&
        face < 0.2 &&
        e.up > 0.85 &&
        (e.see || (e.seeT < 1.3 && Math.random() < dt * 2)) &&
        this.list.filter((q) => q.alive && q !== e && q.burst > 0).length < 2
      ) {
        const d = e.pos.distanceTo(p.pos);
        e.burst = d > 16 ? 1 + ((Math.random() * 2) | 0) : 2 + ((Math.random() * 4) | 0);
      }
      if (e.mag <= 0 && e.rel <= 0) {
        e.rel = 2.8;
        e.burst = 0;
        this.G.audio.play('magOut', { pos: e.pos, g: 0.8 });
        this.G.audio.play('magIn', { pos: e.pos, g: 0.9, delay: 1.7 });
      }
      e.aimP = damp(
        e.aimP,
        Math.atan2(e.last.y - 0.12 - this.eye(e).y, Math.hypot(e.last.x - e.pos.x, e.last.z - e.pos.z)),
        10,
        dt,
      );
    }
    if (e.st !== 'combat') e.aimP = damp(e.aimP, 0, 5, dt);
    // movement
    let tx = 0,
      tz = 0;
    if (e.path) {
      const [x, z] = e.path[0],
        dx = x - e.pos.x,
        dz = z - e.pos.z,
        d = Math.hypot(dx, dz);
      if (d < 0.25) {
        e.path.shift();
        if (!e.path.length) e.path = null;
      } else {
        const s = e.sp * (e.flinch.length() > 0.06 ? 0.4 : 1);
        tx = (dx / d) * s;
        tz = (dz / d) * s;
        if (look === null || (e.st === 'combat' && !e.see && e.sp > 3)) look = Math.atan2(-dx, -dz);
      }
    }
    for (const q of this.list)
      if (q !== e && q.alive) {
        const dx = e.pos.x - q.pos.x,
          dz = e.pos.z - q.pos.z,
          d = Math.hypot(dx, dz);
        if (d < 0.8 && d > 0.01) {
          tx += (dx / d) * 1.4 * (1 - d / 0.8);
          tz += (dz / d) * 1.4 * (1 - d / 0.8);
        }
      }
    e.vel.x = damp(e.vel.x, tx, 8, dt);
    e.vel.z = damp(e.vel.z, tz, 8, dt);
    e.pos.x += e.vel.x * dt;
    e.pos.z += e.vel.z * dt;
    const v = Math.hypot(e.vel.x, e.vel.z);
    if (v > 0.05) collide(e.pos, 1.7, 0.28);
    {
      const dx = e.pos.x - p.pos.x,
        dz = e.pos.z - p.pos.z,
        d = Math.hypot(dx, dz);
      if (d < 0.6 && d > 0.01) {
        p.pos.x -= (dx / d) * (0.6 - d);
        p.pos.z -= (dz / d) * (0.6 - d);
      }
    }
    if (look !== null && look !== undefined) {
      const w = wrap(look - e.yaw),
        m = (e.st === 'combat' ? 7.5 : 3.2) * dt;
      e.yaw += clamp(w * Math.min(1, 9 * dt), -m, m);
    }
    e.cr = damp(e.cr, want, 7, dt);
    e.ph += dt * (v > 0.15 ? 2.6 + v * 1.75 : 0);
    const s = Math.floor(e.ph / Math.PI);
    if (s !== e.stepS) {
      e.stepS = s;
      if (v > 0.4)
        this.G.audio.play('step', { pos: e.pos, g: 0.5 + v * 0.22, wet: 0.5, occl: !clear(this.eye(e), p.eye) });
    }
  }
  fire(e) {
    const { player: p, fx, audio } = this.G;
    e.mag--;
    e.rec = 1;
    const mz = V(0, 0.035, -0.66).applyQuaternion(e.gq).add(e.gp),
      T = e.last.clone();
    T.y -= 0.22;
    const d = T.sub(mz),
      D = d.length();
    d.divideScalar(D);
    const sg =
        (lerp(0.058, 0.016, e.tgt) + e.vel.length() * 0.008 + (e.first-- > 0 && D > 5 ? 0.05 : 0)) * this.G.dif.aim +
        p.vel.length() * 0.0032 +
        e.sup * 0.02 +
        (D > 18 ? 0.004 : 0),
      r = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * sg;
    d.x += r();
    d.y += r() * 0.8;
    d.z += r();
    d.normalize();
    e.whizzed = 0;
    const oc = !clear(mz, p.eye);
    this.G.bullet(mz.clone().addScaledVector(d, 0.02), d, e, true);
    fx.flash(mz, e.gq, false);
    audio.play('ak', { pos: mz, g: 1.5, wet: 0.9, occl: oc });
    fx.smoke(mz, d.clone().multiplyScalar(2), { a: 0.2, grow: 0.6 });
    const o = fx.bit(
      fx.shells,
      V(0.03, 0.06, -0.08).applyQuaternion(e.gq).add(e.gp),
      V(2.4, 1.6, 0.4).applyQuaternion(e.gq),
      1,
    );
    o.snd = 'shell';
  }
  // ---------- pose ----------
  joints(e, dt) {
    const j = e.j,
      v = Math.hypot(e.vel.x, e.vel.z),
      c = e.cr,
      f = V(-Math.sin(e.yaw), 0, -Math.cos(e.yaw)),
      r = V(-f.z, 0, f.x),
      t = this.G.player.time + e.id * 3,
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
    const g = A(
      V(),
      lerp(0.1, 0.1, u),
      py + lerp(0.2, 0.49, u) - c * 0.03,
      ln + lerp(0.24, 0.31, u) - e.rec * 0.025,
    ).add(e.flinch);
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
  pose(dt) {
    const M = this.mesh;
    let b = 0;
    const Bl = (p, w, l, y) => {
      _M.compose(V(p.x, 0.012, p.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), y || 0), V(w, 1, l));
      this.blob.setMatrixAt(b++, _M);
    };
    for (let i = 0; i < MAX; i++) {
      const e = this.list[i];
      if (!e) {
        for (const k in M) for (let q = 0; q < M[k].count / MAX; q++) M[k].setMatrixAt((i * M[k].count) / MAX + q, HID);
        continue;
      }
      if (e.alive) this.joints(e, dt);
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
    this.blob.count = b;
    this.blob.instanceMatrix.needsUpdate = true;
  }
  update(dt) {
    for (const e of this.list)
      if (e.alive) {
        if ((e.think -= dt) <= 0) {
          e.think += 0.1;
          if (e.think < 0) e.think = 0.1;
          this.sense(e, 0.1);
        }
        this.brain(e, dt);
      } else this.ragdoll(e, dt);
    this.pose(dt);
  }
}
