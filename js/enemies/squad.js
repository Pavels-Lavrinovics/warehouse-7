// The enemy squad: spawning, meshes, hits, and the update of every enemy
import * as THREE from 'three';
import { ENEMY, GUN } from '../config.js';
import { dynMat } from '../render/materials.js';
import { ENEMY_SPAWNS } from '../level.js';
import { V, clamp, rand } from '../util.js';
import { nearest, cx, cz } from './nav.js';
import { GEO, CL } from './model.js';
import { MAX, pose } from './pose.js';
import { startRagdoll, pushRagdoll, stepRagdoll } from './ragdoll.js';
import { alertEnemy, spot, sense, brain } from './brain.js';

export class Squad {
  constructor(scene, G) {
    this.G = G;
    this.mesh = {};
    const mk = (k, n) => {
      const m = new THREE.InstancedMesh(GEO[k](), dynMat({ side: THREE.DoubleSide }), n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.name = 'enemies';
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
    const s = ENEMY_SPAWNS.map((p) => [Math.random(), p])
      .sort((a, b) => a[0] - b[0])
      .slice(0, this.G.explore ? 0 : ENEMY.count)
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
      hp: ENEMY.hp,
      dmg: ENEMY.damage,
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
      mag: ENEMY.magazine,
      rel: 0,
      tgt: 0,
      sup: 0,
      flinch: V(),
      think: rand(0.5),
      role: Math.random() < ENEMY.hunters ? 'hunt' : 'hold',
      plan: null,
      planT: 0,
      j: Array.from({ length: 15 }, () => V()),
      pr: null,
      rec: 0,
      stepS: 0,
    };
  }
  hear(p, r) {
    for (const e of this.list)
      if (e.alive && e.st !== 'combat') {
        const d = Math.hypot(p.x - e.pos.x, p.z - e.pos.z);
        if (d < r) alertEnemy(e, p, r > 20 ? rand(1.2, 5) : rand(0.2, 0.7));
      }
  }
  nearMiss(p) {
    for (const e of this.list)
      if (e.alive) {
        const d = p.distanceTo(V(e.pos.x, 1.1, e.pos.z));
        if (d < 1.7) {
          e.sup = Math.min(2.2, e.sup + 0.7);
          alertEnemy(e, this.G.player.eye, 0.1);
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
      e.hp -= GUN.damage[part] * k;
      e.flinch.addScaledVector(d, 0.16);
      e.sup = 1.2;
      e.react = Math.max(e.react, rand(...ENEMY.react.hit));
      e.burst = 0;
      if (e.hp <= 0) this.kill(e, d);
      else {
        spot(this, e, 0.2);
        e.plan = null;
      }
    }
    if (!e.alive && e.pr) pushRagdoll(e, d, p, part);
  }
  kill(e, d) {
    e.alive = false;
    this.down++;
    startRagdoll(e);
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
      if (q.alive && Math.hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z) < ENEMY.deathRange)
        alertEnemy(q, this.G.player.eye, rand(0.3, 1));
    if (this.down === this.list.length && this.G.player.alive) this.G.onClear();
  }
  pose(dt) {
    pose(this, dt);
  }
  update(dt) {
    for (const e of this.list)
      if (e.alive) {
        if ((e.think -= dt) <= 0) {
          e.think += 0.1;
          if (e.think < 0) e.think = 0.1;
          sense(this, e, 0.1);
        }
        brain(this, e, dt);
      } else stepRagdoll(e, dt);
    this.pose(dt);
  }
}
