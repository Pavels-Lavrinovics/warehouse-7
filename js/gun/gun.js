// M4A1 mechanics: firing, recoil, reload, poses
import * as THREE from 'three';
import { GUN, VOLUME } from '../config.js';
import { U } from '../render/uniforms.js';
import { V, Spring, clamp, lerp, smooth, damp, rand } from '../util.js';
import { buildM4 } from './model.js';

const E = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)),
  P = {
    guard: [V(0, -0.002, -0.3), E(0, 0.06, 0)],
    mag: [V(0, -0.142, -0.158), E(-1.75, 0, 0.5)],
    below: [V(-0.03, -0.31, -0.12), E(-1.6, 0.1, 0.7)],
    pouch: [V(-0.12, -0.5, 0.12), E(-1.2, 0.2, 0.9)],
    bolt: [V(-0.052, -0.028, -0.118), E(-0.5, 0.5, -0.7)],
  };
const TL = {
  tac: {
    dur: 2.45,
    k: [
      [0, 'guard'],
      [0.38, 'mag'],
      [0.52, 'mag'],
      [0.95, 'pouch'],
      [1.12, 'pouch'],
      [1.5, 'below'],
      [1.72, 'mag'],
      [1.86, 'mag'],
      [2.4, 'guard'],
    ],
    out: 0.5,
    swap: 1.0,
    ins: 1.72,
  },
  empty: {
    dur: 2.75,
    k: [
      [0, 'guard'],
      [0.55, 'pouch'],
      [0.7, 'pouch'],
      [1.12, 'below'],
      [1.36, 'mag'],
      [1.5, 'mag'],
      [1.8, 'bolt'],
      [1.95, 'bolt'],
      [2.65, 'guard'],
    ],
    drop: 0.22,
    swap: 0.6,
    ins: 1.36,
    rel: 1.88,
  },
};
const MUZZLE = V(0, 0, -0.58),
  SIGHT = V(0, 0.0755, -0.088);

export class Gun {
  constructor(scene, G) {
    this.G = G;
    this.m = buildM4();
    for (const o of [this.m.root, ...this.m.arms]) o.name = 'weapon and hands';
    scene.add(this.m.root, ...this.m.arms);
    this.sp = {
      z: new Spring(420, 27),
      p: new Spring(230, 19),
      y: new Spring(200, 17),
      r: new Spring(260, 15),
      up: new Spring(300, 24),
    };
    this.pos = V();
    this.q = new THREE.Quaternion();
    this.swayX = this.swayY = 0;
    this.reset();
  }
  reset() {
    Object.assign(this, {
      ammo: GUN.magazine,
      chamber: true,
      mags: GUN.mags,
      auto: true,
      ads: 0,
      cd: 0,
      since: 9,
      heat: 0,
      rl: null,
      locked: false,
      held: false,
      wall: 0,
      spr: 0,
      coverOpen: 0,
      burst: 0,
      hud: 3,
      smokeT: 0,
      kick: 0,
      sw: 0,
    });
    this.m.mag.visible = true;
  }
  get busy() {
    return !!this.rl;
  }
  world(v, o = V()) {
    return o.copy(v).applyQuaternion(this.q).add(this.pos);
  }
  fwd() {
    return V(0, 0, -1).applyQuaternion(this.q);
  }
  reload() {
    if (this.away || this.rl || this.mags <= 0 || this.ammo >= GUN.magazine) return;
    const e = !this.chamber;
    this.rl = { t: 0, d: e ? TL.empty : TL.tac, e, f: {} };
    this.G.audio.play('cloth', { g: 0.5 });
  }
  mode() {
    if (this.away) return;
    this.auto = !this.auto;
    this.sw = 1;
    this.hud = 2;
    this.G.audio.play('selector', { g: 0.5 });
  }
  shoot() {
    const { fx, audio, player } = this.G;
    this.cd = Math.max(this.cd, -0.02) + 60 / GUN.rpm;
    this.since = 0;
    this.coverOpen = 1;
    this.hud = 1.2;
    this.ammo > 0 ? this.ammo-- : (this.chamber = false);
    if (!this.chamber) this.locked = true; // the chambered round is gone, the next one comes from the magazine
    this.burst++;
    this.heat = Math.min(1, this.heat + 0.07);
    // the point the sight is on; the bullet travels there from the muzzle
    const f = this.fwd(),
      s = this.world(SIGHT),
      mz = this.world(MUZZLE),
      d = this.G.sightDist(s, f),
      t = d < 2.5 ? f.clone() : s.addScaledVector(f, d).sub(mz).normalize();
    this.G.shotsFired++;
    this.G.noise(player.pos, GUN.noise);
    t.x += rand(-1, 1) * GUN.spread;
    t.y += rand(-1, 1) * GUN.spread;
    t.z += rand(-1, 1) * GUN.spread;
    this.G.bullet(mz, t.normalize(), 'player', this.burst % 4 === 0);
    // recoil
    const { recoil } = GUN,
      a = this.ads,
      c = player.crouch,
      k = lerp(recoil.hip, 1, a) * lerp(1, recoil.crouch, c),
      up = Math.min(recoil.burst.max, recoil.burst.from + this.burst * recoil.burst.perShot);
    this.sp.z.v += 2.1 * k;
    this.sp.p.v += rand(0.85, 1.15) * 0.62 * k * up;
    this.sp.y.v += rand(-1, 1) * 0.42 * k;
    this.sp.r.v += rand(-1, 0.6) * 1.5 * k;
    this.sp.up.v += 0.16 * k;
    player.aimPitch += rand(...recoil.up) * k * up;
    player.aimYaw += rand(...recoil.side) * k;
    player.shake(0.55);
    // sound, flash, smoke, casing
    audio.play('shot', { g: VOLUME.shot, wet: 0.8 });
    fx.flash(mz, this.q, true);
    this.kick = 1;
    for (let i = 0; i < 3; i++)
      fx.smoke(
        mz.clone().addScaledVector(f, 0.05 + i * 0.08),
        f
          .clone()
          .multiplyScalar(rand(1.5, 4))
          .add(V(rand(-0.3, 0.3), rand(-0.1, 0.4), rand(-0.3, 0.3))),
        { a: 0.13 + this.heat * 0.12, grow: rand(0.3, 0.6) },
      );
    const r = V(1, 0, 0).applyQuaternion(this.q),
      u = V(0, 1, 0).applyQuaternion(this.q),
      ej = this.world(V(0.024, 0.006, -0.088));
    const o = fx.bit(
      fx.shells,
      ej,
      r
        .clone()
        .multiplyScalar(rand(2.1, 3))
        .addScaledVector(u, rand(1.1, 1.9))
        .addScaledVector(f, rand(-1.3, -0.3))
        .add(player.vel),
      1,
      40,
    );
    o.snd = 'shell';
    o.q.copy(this.q).multiply(E(-Math.PI / 2, 0, 0));
    fx.smoke(ej, r.multiplyScalar(0.8), { a: 0.07, size: 0.015, grow: 0.15, life: 0.4 });
  }
  // nothing in the hands while exploring the map: the author judges the building there
  get away() {
    return this.G.explore;
  }
  light(pos, dir) {
    U.uTorchP.value.copy(pos);
    U.uTorchD.value.copy(dir);
    U.uTorchI.value = this.torch ? 26 : 0;
  }
  update(dt, inp) {
    const { player, audio, fx } = this.G,
      m = this.m;
    for (const o of [m.root, ...m.arms]) o.visible = !this.away;
    if (this.away) {
      // the flashlight still works, held next to the eye
      const aim = new THREE.Quaternion().setFromEuler(new THREE.Euler(player.aimPitch, player.aimYaw, 0, 'YXZ'));
      this.light(V(0.08, -0.14, -0.3).applyQuaternion(aim).add(player.eye), V(0, 0, -1).applyQuaternion(aim));
      return;
    }
    this.cd -= dt;
    this.since += dt;
    this.heat = Math.max(0, this.heat - dt * 0.12);
    this.hud -= dt;
    this.sw = Math.max(0, this.sw - dt * 5);
    const sprint = player.sprinting && !inp.fire,
      wantAds = inp.ads && !this.rl && !sprint && player.alive;
    this.ads = damp(this.ads, wantAds ? 1 : 0, wantAds ? 10 : 12, dt);
    this.spr = damp(this.spr, sprint ? 1 : 0, 9, dt);
    this.wall = damp(this.wall, player.wallNear, 9, dt);
    const can = player.alive && !this.rl && this.spr < 0.35 && this.wall < 0.55;
    if (!inp.fire) {
      this.held = false;
      if (this.since > 0.12) this.burst = 0;
    }
    if (inp.fire && can && this.cd <= 0 && (this.auto || !this.held)) {
      if (this.chamber && !this.locked) this.shoot();
      else if (!this.held) {
        audio.play('trigger', { g: 0.6 });
        this.hud = 2;
        if (this.mags > 0) this.dry = 0.25;
      }
      this.held = true;
    }
    if (this.dry > 0 && (this.dry -= dt) <= 0) this.reload();
    // reload
    let hp = P.guard[0],
      hq = P.guard[1],
      inHand = false,
      rp = 0;
    if (this.rl) {
      const R = this.rl,
        D = R.d,
        f = R.f;
      R.t += dt;
      const once = (k, t, fn) => {
        if (t !== undefined && R.t >= t && !f[k]) {
          f[k] = 1;
          fn();
        }
      };
      once('drop', D.drop, () => {
        audio.play('magOut', { g: 0.6 });
        m.mag.visible = false;
        fx.dropMag(this);
      });
      once('out', D.out, () => {
        audio.play('magOut', { g: 0.7 });
      });
      once('swap', D.swap, () => {
        audio.play('cloth', { g: 0.6 });
        m.mag.visible = true;
      });
      once('ins', D.ins, () => {
        audio.play('magIn', { g: 0.9 });
        this.sp.up.v += 0.35;
        this.sp.p.v += 0.25;
        this.mags--;
        this.ammo = GUN.magazine;
        f.done = 1;
      });
      once('rel', D.rel, () => {
        audio.play('bolt', { g: 1 });
        this.locked = false;
        this.chamber = true;
        this.ammo--;
        this.sp.r.v += 1.2;
        this.sp.p.v -= 0.2;
      });
      let i = 0;
      while (i < D.k.length - 2 && D.k[i + 1][0] < R.t) i++;
      const [t0, a] = D.k[i],
        [t1, b] = D.k[i + 1],
        q = smooth((R.t - t0) / (t1 - t0));
      hp = P[a][0].clone().lerp(P[b][0], q);
      hq = P[a][1].clone().slerp(P[b][1], q);
      if (a !== b) hp.x -= Math.sin(q * Math.PI) * 0.035;
      inHand = (D.out ? R.t > D.out : R.t > D.swap) && R.t < D.ins;
      rp = smooth(R.t / 0.35) * smooth((D.dur - R.t) / 0.5);
      if (R.t >= D.dur) {
        this.rl = null;
        this.hud = 2.5;
      }
    }
    m.lh.position.copy(hp);
    m.lh.quaternion.copy(hq);
    if (inHand) {
      m.mag.position.copy(hp).sub(P.mag[0]);
      m.mag.rotation.set((hq.x - P.mag[1].x) * 1.4, 0, (hq.z - P.mag[1].z) * 1.6);
    } else {
      m.mag.position.set(0, 0, 0);
      m.mag.rotation.set(0, 0, 0);
    }
    // bolt: about 60 ms of travel per shot
    const c = this.since / 0.062,
      bk = this.locked ? 1 : c < 1 ? (c < 0.4 ? smooth(c / 0.4) : 1 - smooth((c - 0.4) / 0.6)) : 0;
    m.bolt.position.z = bk * 0.068;
    m.cover.rotation.z = -this.coverOpen * 2.9;
    if (this.locked && this.since < 0.1)
      this.lockSnd = this.lockSnd || (audio.play('click', { g: 0.4, delay: 0.03 }), 1);
    if (!this.locked) this.lockSnd = 0;
    m.trig.rotation.x = inp.fire && player.alive ? 0.28 : 0;
    m.finger.position.z = -0.02 + (inp.fire ? 0.004 : 0);
    m.sel.rotation.x = damp(m.sel.rotation.x, this.auto ? Math.PI * 0.95 : Math.PI * 0.5, 25, dt);
    // poses: shoulder, aiming, sprint, near a wall, reload
    const S = this.sp;
    for (const k in S) S[k].step(dt);
    const A = smooth(this.ads),
      w = this.wall * (1 - 0.2 * A),
      b = player.bob,
      t = player.time,
      calm = lerp(1, 0.35, A);
    this.swayX = damp(this.swayX, clamp(player.dYaw * 0.55, -0.07, 0.07), 9, dt);
    this.swayY = damp(this.swayY, clamp(player.dPitch * 0.5, -0.06, 0.06), 9, dt);
    const br = lerp(1, 0.4, player.crouch) * lerp(1, 0.55, A) * (1 + player.tired);
    const p = V(0.085, -0.148, -0.3).lerp(V(0, -SIGHT.y, -0.262), A);
    p.y += w * -0.03;
    p.z += w * 0.1;
    p.x += this.spr * -0.02;
    p.y -= this.spr * 0.05;
    p.z += this.spr * 0.06;
    p.add(V(-0.02, 0.055, -0.02).multiplyScalar(rp));
    p.x += Math.sin(b) * 0.008 * player.move * calm + Math.sin(t * 0.7) * 0.0012 * br - this.swayX * 0.12;
    p.y +=
      (-Math.abs(Math.cos(b)) * 0.01 + 0.005) * player.move * calm + Math.sin(t * 1.35) * 0.0018 * br + S.up.x * 0.4;
    p.z += S.z.x * lerp(0.62, 0.5, A);
    const pitch =
      S.p.x +
      Math.sin(t * 1.35 + 0.6) * 0.0022 * br +
      Math.sin(t * 0.53) * 0.0018 * br -
      this.swayY * 0.5 * calm +
      w * 0.75 -
      this.spr * 0.42 +
      rp * 0.16 +
      Math.cos(b * 2) * 0.006 * player.move * calm;
    const yaw =
      S.y.x +
      Math.sin(t * 0.83) * 0.0026 * br +
      this.swayX * 0.6 * calm +
      this.spr * 0.62 +
      rp * 0.1 +
      Math.sin(b) * 0.008 * player.move * calm;
    const roll =
      S.r.x * 0.35 +
      this.swayX * 0.5 +
      lerp(-0.05, 0, A) +
      rp * -0.42 +
      this.spr * 0.25 +
      w * 0.12 +
      player.lean * -0.05;
    const aim = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(player.aimPitch, player.aimYaw, player.lean * -0.16, 'YXZ'),
    );
    this.pos.copy(p).applyQuaternion(aim).add(player.eye);
    this.q.copy(aim).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')));
    if (!player.alive) {
      this.dead = Math.min(1, (this.dead || 0) + dt * 1.6);
      this.pos.add(
        V(0.1, -0.9, -0.2)
          .applyQuaternion(aim)
          .multiplyScalar(this.dead ** 2),
      );
      this.q.multiply(E(-this.dead, 0.4 * this.dead, this.dead));
    } else this.dead = 0;
    m.root.position.copy(this.pos);
    m.root.quaternion.copy(this.q);
    m.root.updateMatrixWorld(true);
    const g = m.glass.material.uniforms;
    g.f.value.copy(this.fwd());
    g.r.value.set(1, 0, 0).applyQuaternion(this.q);
    g.u.value.set(0, 1, 0).applyQuaternion(this.q);
    // forearms stretch from the hands to the elbows
    const el = [V(0.3, -0.36, 0.06), V(-0.27, -0.36, -0.02)].map((v) => v.applyQuaternion(aim).add(player.eye));
    [
      [V(0.036, -0.112, 0.03), 0],
      [V(-0.032, -0.056, 0.045), 1],
    ].forEach(([o, i]) => {
      const h = i ? o.applyMatrix4(m.lh.matrixWorld) : this.world(o),
        d = el[i].clone().sub(h),
        L = d.length();
      const a = m.arms[i];
      a.position.copy(h);
      a.quaternion.setFromUnitVectors(V(0, 0, -1), d.divideScalar(L));
      a.scale.set(1, 1, L);
    });
    // barrel smoke after a burst
    if (this.heat > 0.35 && this.since > 0.08 && this.since < 3) {
      this.smokeT -= dt;
      if (this.smokeT < 0) {
        this.smokeT = 0.035;
        fx.smoke(this.world(MUZZLE), V(rand(-0.04, 0.04), 0.22, rand(-0.04, 0.04)), {
          size: 0.008,
          grow: 0.12,
          a: 0.16 * this.heat * (1 - this.since / 3),
          life: 0.9,
          drag: 1,
          g: -0.1,
        });
      }
    }
    this.light(this.world(V(-0.041, 0.004, -0.39)), this.fwd());
    this.kick = Math.max(0, this.kick - dt * 22);
  }
}
