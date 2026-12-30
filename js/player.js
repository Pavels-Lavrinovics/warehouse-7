import * as THREE from 'three';
import { PLAYER, VOLUME } from './config.js';
import { boxes, ray, hit, PLAYER_START } from './level.js';
import { V, Spring, clamp, damp, lerp, wrap, rand } from './util.js';

const R = 0.3;
export function collide(p, h, r = R) {
  // push a cylinder out of the boxes
  for (let it = 0; it < 3; it++)
    for (const b of boxes) {
      if (b.b[1] <= p.y + 0.32 || b.a[1] >= p.y + h) continue;
      const cx = clamp(p.x, b.a[0], b.b[0]),
        cz = clamp(p.z, b.a[2], b.b[2]),
        dx = p.x - cx,
        dz = p.z - cz,
        d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * r;
        p.z = cz + (dz / d) * r;
      } else {
        const o = [p.x - b.a[0], b.b[0] - p.x, p.z - b.a[2], b.b[2] - p.z],
          i = o.indexOf(Math.min(...o));
        if (i === 0) p.x = b.a[0] - r;
        else if (i === 1) p.x = b.b[0] + r;
        else if (i === 2) p.z = b.a[2] - r;
        else p.z = b.b[2] + r;
      }
    }
}
export function floorAt(x, z, y) {
  let f = 0;
  for (const b of boxes)
    if (
      b.b[1] <= y + 0.34 &&
      b.b[1] > f &&
      x > b.a[0] - 0.12 &&
      x < b.b[0] + 0.12 &&
      z > b.a[2] - 0.12 &&
      z < b.b[2] + 0.12
    )
      f = b.b[1];
  return f;
}

export class Player {
  constructor(cam, G) {
    this.cam = cam;
    this.G = G;
    this.eye = V();
    this.vel = V();
    this.pos = V();
    this.sh = { x: new Spring(900, 26), y: new Spring(800, 24), z: new Spring(700, 22) };
    this.reset();
  }
  reset() {
    Object.assign(this, {
      hp: PLAYER.hp,
      alive: true,
      aimYaw: PLAYER_START.yaw,
      aimPitch: 0,
      camYaw: PLAYER_START.yaw,
      camPitch: 0,
      crouch: 0,
      lean: 0,
      bob: 0,
      move: 0,
      time: 0,
      dYaw: 0,
      dPitch: 0,
      wallNear: 0,
      tired: 0,
      hurt: 0,
      glitch: 0,
      fallT: 0,
      vy: 0,
      h: 1.5,
      stepPh: 0,
      landed: 0,
      vyaw: 0,
      vpitch: 0,
      lastHit: 9,
    });
    this.pos.set(PLAYER_START.x, 0, PLAYER_START.z);
    this.vel.set(0, 0, 0);
    this.sprinting = false;
  }
  shake(a) {
    this.sh.x.v += rand(-0.6, 1) * a * 0.55;
    this.sh.y.v += rand(-1, 1) * a * 0.4;
    this.sh.z.v += rand(-1, 1) * a * 0.9;
  }
  look(dx, dy, s) {
    if (!this.alive) return;
    this.aimYaw -= dx * s;
    this.aimPitch = clamp(this.aimPitch - dy * s, -1.35, 1.35);
    this.acX = (this.acX || 0) - dx * s;
    this.acY = (this.acY || 0) - dy * s;
  }
  damage(d, from) {
    if (!this.alive || this.G.god) return;
    this.hp -= d;
    this.hurt = Math.min(1, this.hurt + 0.75);
    this.glitch = 1;
    this.lastHit = 0;
    this.shake(4.5);
    this.G.audio.play('flesh', { g: 1.4 });
    this.G.audio.play('ear', { g: 0.8, wet: 0 });
    this.aimPitch += rand(-0.03, 0.06);
    this.aimYaw += rand(-0.06, 0.06);
    if (this.hp <= 0) {
      this.alive = false;
      this.fallT = 0;
      this.G.audio.play('fall', { g: 1.2, delay: 0.45 });
      this.G.onDeath(from);
    }
  }
  update(dt, inp) {
    this.time += dt;
    const al = this.alive;
    this.lastHit += dt;
    const { audio } = this.G;
    this.crouch = damp(this.crouch, inp.crouch && al ? 1 : 0, 9, dt);
    const ads = this.G.gun.ads;
    let mx = al ? (inp.right ? 1 : 0) - (inp.left ? 1 : 0) : 0,
      mz = al ? (inp.back ? 1 : 0) - (inp.fwd ? 1 : 0) : 0;
    const l = Math.hypot(mx, mz) || 1;
    mx /= l;
    mz /= l;
    this.sprinting = al && inp.sprint && mz < -0.5 && !inp.crouch && !inp.ads && !this.G.gun.busy && this.tired < 1;
    if (this.G.explore) this.tired = 0;
    this.tired = clamp(this.tired + (this.sprinting ? dt / PLAYER.sprintTime : -dt / PLAYER.restTime), 0, 1.02);
    const { speed, noise, regen } = PLAYER;
    const sp =
        (this.sprinting
          ? speed.sprint
          : lerp(lerp(speed.walk, speed.crouch, this.crouch), lerp(speed.aim, speed.aimCrouch, this.crouch), ads)) *
        (this.hp < PLAYER.weakBelow ? PLAYER.weakSpeed : 1),
      s = Math.sin(this.aimYaw),
      c = Math.cos(this.aimYaw),
      tx = (mx * c + mz * s) * sp,
      tz = (-mx * s + mz * c) * sp;
    this.vel.x = damp(this.vel.x, tx, 9, dt);
    this.vel.z = damp(this.vel.z, tz, 9, dt);
    const f = floorAt(this.pos.x, this.pos.z, this.pos.y),
      gr = this.pos.y <= f + 0.02 && this.vy <= 0;
    if (gr) {
      if (this.vy < -2) {
        this.landed = 0.06;
        audio.play(this.G.inPuddle(this.pos) ? 'puddle' : 'step', { g: 0.7 });
      }
      this.vy = 0;
      this.pos.y = damp(this.pos.y, f, 16, dt);
      if (inp.jump && al && this.crouch < 0.4) {
        this.vy = PLAYER.jump;
        this.pos.y = f + 0.03;
        audio.play('cloth', { g: 0.4 });
      }
    } else {
      this.vy -= 9.81 * dt;
      this.pos.y = Math.max(f, this.pos.y + this.vy * dt);
    }
    inp.jump = false;
    const H = lerp(1.72, 1.15, this.crouch),
      n = Math.max(1, Math.ceil((Math.hypot(this.vel.x, this.vel.z) * dt) / 0.12));
    for (let i = 0; i < n; i++) {
      this.pos.x += (this.vel.x * dt) / n;
      this.pos.z += (this.vel.z * dt) / n;
      collide(this.pos, H);
    }
    const v = Math.hypot(this.vel.x, this.vel.z);
    this.move = damp(this.move, gr ? Math.min(v / 3, 1.5) : 0, 8, dt);
    this.bob += dt * (v > 0.2 ? 3.6 + v * 1.55 : 0);
    const ph = Math.floor(this.bob / Math.PI);
    if (ph !== this.stepPh) {
      this.stepPh = ph;
      if (v > 0.4) {
        const loud = this.sprinting ? VOLUME.stepSprint : lerp(VOLUME.stepWalk, VOLUME.stepCrouch, this.crouch);
        audio.play(this.G.inPuddle(this.pos) ? 'puddle' : 'step', { g: loud * VOLUME.step, wet: 0.25 });
        this.G.noise(this.pos, this.sprinting ? noise.sprint : this.crouch > 0.5 ? noise.crouch : noise.walk);
      }
    }
    // the camera trails the aim, like a torso following the hands
    const k = lerp(11, 24, ads);
    this.camYaw += wrap(this.aimYaw - this.camYaw) * (1 - Math.exp(-k * dt));
    this.camPitch = damp(this.camPitch, this.aimPitch, k, dt);
    this.dYaw = this.acX || 0;
    this.dPitch = this.acY || 0;
    this.acX = this.acY = 0;
    const mxl = 0.16;
    const off = wrap(this.aimYaw - this.camYaw);
    if (Math.abs(off) > mxl) this.camYaw = this.aimYaw - Math.sign(off) * mxl;
    let ln = al ? (inp.leanR ? 1 : 0) - (inp.leanL ? 1 : 0) : 0;
    this.lean = damp(this.lean, ln, 9, dt);
    this.landed = damp(this.landed, 0, 8, dt);
    const m = this.move,
      eh = lerp(1.52, 0.98, this.crouch) - this.landed;
    let lx = this.lean * 0.36;
    if (lx) {
      const d = Math.sign(lx),
        rx = Math.cos(this.aimYaw) * d,
        rz = -Math.sin(this.aimYaw) * d;
      if (ray(this.pos.x, this.pos.y + eh, this.pos.z, rx, 0, rz, Math.abs(lx) + 0.15))
        lx = d * Math.max(0, hit.t - 0.15);
    }
    this.eye.set(
      this.pos.x + Math.cos(this.aimYaw) * lx,
      this.pos.y +
        eh -
        Math.abs(this.lean) * 0.05 +
        Math.sin(this.bob * 2) * 0.014 * m +
        Math.sin(this.time * 1.35) * 0.003,
      this.pos.z - Math.sin(this.aimYaw) * lx,
    );
    const S = this.sh;
    S.x.step(dt);
    S.y.step(dt);
    S.z.step(dt);
    const t = this.time,
      hand = 0.0022 + m * 0.003;
    let P =
        this.camPitch +
        S.x.x +
        Math.sin(t * 1.9) * hand * 0.6 +
        Math.sin(t * 3.7 + 1) * hand * 0.35 +
        Math.cos(this.bob * 2) * 0.0065 * m,
      Y = this.camYaw + S.y.x + Math.sin(t * 1.3 + 2) * hand + Math.sin(this.bob) * 0.008 * m,
      Z =
        S.z.x -
        this.lean * 0.17 +
        Math.sin(this.bob) * 0.011 * m +
        Math.sin(t * 0.9) * hand -
        clamp(this.vyaw * 0.004, -0.03, 0.03);
    if (!al) {
      this.fallT += dt;
      const q = clamp(this.fallT / 0.75, 0, 1),
        e = q * q,
        b = Math.max(0, 1 - (this.fallT - 0.75) * 5) * (this.fallT > 0.75 ? 1 : 0);
      this.eye.y = lerp(this.eye.y, this.pos.y + 0.16, e) + Math.sin(this.fallT * 30) * 0.02 * b;
      Z += e * 1.25;
      P = lerp(P, 0.12, e);
    }
    this.cam.position.copy(this.eye);
    this.cam.rotation.set(P, Y, Z);
    this.cam.updateMatrixWorld();
    const w = 1 / Math.max(dt, 0.001);
    this.vyaw = wrap(Y - (this.pY ?? Y)) * w;
    this.vpitch = (P - (this.pP ?? P)) * w;
    this.vroll = (Z - (this.pZ ?? Z)) * w;
    this.pY = Y;
    this.pP = P;
    this.pZ = Z;
    // the weapon is raised when a wall is right ahead
    const d = V(0, 0, -1).applyEuler(new THREE.Euler(this.aimPitch, this.aimYaw, 0, 'YXZ'));
    this.wallNear = ray(this.eye.x, this.eye.y - 0.08, this.eye.z, d.x, d.y, d.z, 1)
      ? clamp((0.88 - hit.t) / 0.4, 0, 1)
      : 0;
    if (al && this.hp < PLAYER.hp && this.lastHit > regen.delay)
      this.hp = Math.min(Math.max(regen.upTo, this.hp), this.hp + dt * regen.rate);
    this.hurt = Math.max(al ? (this.hp < PLAYER.weakBelow ? 0.4 : 0) : 0.6, this.hurt - dt * 0.5);
    this.glitch = Math.max(al ? 0 : 0.25, this.glitch - dt * 2.2);
  }
}
