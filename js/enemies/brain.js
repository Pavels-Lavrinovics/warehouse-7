// Senses, decisions, movement and shooting of one enemy
import { ENEMY, VOLUME } from '../config.js';
import { collide } from '../player.js';
import { V, clamp, lerp, damp, rand, wrap } from '../util.js';
import { grid, cell, cx, cz, covers, clear, findPath } from './nav.js';

function eye(e) {
  return V(e.pos.x, lerp(1.62, 1.08, e.cr), e.pos.z);
}

export function alertEnemy(e, p, delay) {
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

export function spot(squad, e, react) {
  const p = squad.G.player;
  if (e.st !== 'combat') {
    e.st = 'combat';
    e.react = (react ?? rand(...ENEMY.react.spot)) * squad.G.dif.react;
    e.first = 2;
    e.tgt = 0;
    e.plan = null;
    e.path = null;
  }
  e.last = p.eye.clone();
  squad.known = e.last;
  for (const q of squad.list)
    if (q !== e && q.alive && q.st !== 'combat' && Math.hypot(q.pos.x - e.pos.x, q.pos.z - e.pos.z) < ENEMY.callRange)
      alertEnemy(q, p.eye, rand(1, 3));
}

function go(e, x, z, sp) {
  e.path = findPath(e.pos.x, e.pos.z, x, z);
  e.sp = sp;
}

export function sense(squad, e, dt) {
  const p = squad.G.player;
  e.see = false;
  if (!p.alive) return;
  const a = eye(e),
    d = a.distanceTo(p.eye);
  if (d > ENEMY.sight.range) return;
  const ang = Math.abs(wrap(Math.atan2(-(p.eye.x - a.x), -(p.eye.z - a.z)) - e.yaw));
  if (ang > ENEMY.sight.angle[e.st] && d > 1.8) return;
  if (!clear(a, p.eye) && !clear(a, V(p.pos.x, p.eye.y - 0.45, p.pos.z))) return;
  e.see = true;
  if (e.st !== 'combat') {
    e.det +=
      ((dt * ENEMY.detection) / (1 + d * 0.17)) *
      (p.crouch > 0.5 ? 0.55 : 1) *
      (e.st === 'alert' ? 1.7 : 1) *
      (squad.G.gun.torch ? 1.6 : 1) *
      (d < 4 ? 3 : 1);
    if (e.det > 1) spot(squad, e);
  }
}

function cover(squad, e) {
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
      squad.list.some(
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

export function brain(squad, e, dt) {
  const p = squad.G.player;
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
          go(e, x, z, ENEMY.speed.patrol);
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
        go(e, e.last.x, e.last.z, ENEMY.speed.search);
        e.near = true;
      } else {
        look += Math.sin(squad.G.time * 0.9 + e.id) * 0.8;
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
      if ((e.rel -= dt) <= 0) e.mag = ENEMY.magazine;
    }
    if (!P) {
      const c = cover(squad, e);
      e.plan = c ? { ...c, s: 'run' } : { s: 'stand' };
      e.planT = c ? 5 : rand(1.2, 2.5);
      if (c) go(e, c.x, c.z, ENEMY.speed.run);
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
        e.react = rand(...ENEMY.react.peek) * squad.G.dif.react;
        if (!P.pk.up) go(e, P.pk.x, P.pk.z, ENEMY.speed.peek);
      }
    } else if (P.s === 'peek') {
      if (e.sup > 0.9 || e.planT < 0) {
        P.n = (P.n || 0) + 1;
        if (e.seeT > 5) {
          e.plan = e.role === 'hunt' || Math.random() < 0.4 ? { s: 'push' } : { ...P, s: 'hide' };
          e.planT = 8;
          if (e.plan.s === 'push') go(e, e.last.x, e.last.z, ENEMY.speed.push);
        } else if (P.n > 2 && Math.random() < 0.6) e.plan = null;
        else {
          P.s = 'hide';
          e.planT = rand(0.7, 2.2);
          if (!P.pk.up) go(e, P.x, P.z, ENEMY.speed.hide);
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
    e.tgt = e.see ? Math.min(1, e.tgt + dt * ENEMY.spread.settleRate) : Math.max(0, e.tgt - dt);
    if (e.burst > 0 && e.cd <= 0) {
      fire(squad, e);
      e.burst--;
      e.cd = e.burst ? ENEMY.shotInterval : rand(...ENEMY.burstPause) + (e.sup > 0.3 ? 0.4 : 0);
    } else if (
      !e.burst &&
      e.cd <= 0 &&
      e.react <= 0 &&
      !hiding &&
      e.rel <= 0 &&
      face < 0.2 &&
      e.up > 0.85 &&
      (e.see || (e.seeT < 1.3 && Math.random() < dt * 2)) &&
      squad.list.filter((q) => q.alive && q !== e && q.burst > 0).length < ENEMY.maxShooters
    ) {
      const d = e.pos.distanceTo(p.pos);
      e.burst = d > 16 ? 1 + ((Math.random() * 2) | 0) : 2 + ((Math.random() * 4) | 0);
    }
    if (e.mag <= 0 && e.rel <= 0) {
      e.rel = ENEMY.reload;
      e.burst = 0;
      squad.G.audio.play('magOut', { pos: e.pos, g: 0.8 });
      squad.G.audio.play('magIn', { pos: e.pos, g: 0.9, delay: 1.7 });
    }
    e.aimP = damp(
      e.aimP,
      Math.atan2(e.last.y - 0.12 - eye(e).y, Math.hypot(e.last.x - e.pos.x, e.last.z - e.pos.z)),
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
  for (const q of squad.list)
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
      squad.G.audio.play(squad.G.inPuddle(e.pos) ? 'puddle' : 'step', {
        pos: e.pos,
        g: VOLUME.enemyStep + v * 0.22,
        wet: 0.5,
        occl: !clear(eye(e), p.eye),
      });
  }
}

function fire(squad, e) {
  const { player: p, fx, audio } = squad.G,
    { spread } = ENEMY;
  e.mag--;
  e.rec = 1;
  const mz = V(0, 0.035, -0.66).applyQuaternion(e.gq).add(e.gp),
    T = e.last.clone();
  T.y -= 0.22;
  const d = T.sub(mz),
    D = d.length();
  d.divideScalar(D);
  const sg =
      (lerp(spread.start, spread.settled, e.tgt) +
        e.vel.length() * spread.moving +
        (e.first-- > 0 && D > 5 ? spread.firstShots : 0)) *
        squad.G.dif.aim +
      p.vel.length() * spread.target +
      e.sup * spread.suppressed +
      (D > 18 ? 0.004 : 0),
    r = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * sg;
  d.x += r();
  d.y += r() * 0.8;
  d.z += r();
  d.normalize();
  e.whizzed = 0;
  const oc = !clear(mz, p.eye);
  squad.G.bullet(mz.clone().addScaledVector(d, 0.02), d, e, true);
  fx.flash(mz, e.gq, false);
  audio.play('ak', { pos: mz, g: VOLUME.enemyShot, wet: 0.9, occl: oc });
  fx.smoke(mz, d.clone().multiplyScalar(2), { a: 0.2, grow: 0.6 });
  const o = fx.bit(
    fx.shells,
    V(0.03, 0.06, -0.08).applyQuaternion(e.gq).add(e.gp),
    V(2.4, 1.6, 0.4).applyQuaternion(e.gq),
    1,
  );
  o.snd = 'shell';
}
