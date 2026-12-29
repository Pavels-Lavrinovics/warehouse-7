// Bullet flight for the player and the enemies: hits, near misses, penetration
import { ENEMY, PENETRATION, VOLUME } from './config.js';
import { boxes, ray, hit, K } from './level.js';
import { V } from './util.js';

// share of damage left after passing through
const HOLLOW = { [K.WOOD]: PENETRATION.wood, [K.CARD]: PENETRATION.card, [K.PLASTER]: PENETRATION.plaster };

export function setupBullets(G) {
  // distance to whatever the sight is on
  G.sightDist = (o, d) => {
    let t = ray(o.x, o.y, o.z, d.x, d.y, d.z, 80, true) ? hit.t : 60;
    const e = G.squad.hitTest(o, d, t);
    return e ? e.t : t;
  };
  G.bullet = (o, d, who, tracer, dmg = 1) => {
    const s = o.clone();
    let end = null;
    if (who === 'player') {
      // the muzzle may poke through cover: check the segment from the eyes first
      const e = G.player.eye,
        q = s.clone().sub(e),
        L = q.length();
      q.divideScalar(L);
      if (ray(e.x, e.y, e.z, q.x, q.y, q.z, L, true)) s.copy(e);
    }
    for (let k = 0; k < 4; k++) {
      const got = ray(s.x, s.y, s.z, d.x, d.y, d.z, 90, true),
        t = got ? hit.t : 90,
        h = { ...hit };
      if (who === 'player') {
        const e = G.squad.hitTest(s, d, t);
        if (e) {
          end = s.clone().addScaledVector(d, e.t);
          G.hits++;
          G.squad.damage(e, d, end, dmg);
          break;
        }
      } else {
        const p = G.player,
          c = p.eye,
          r = c.clone().sub(s),
          tt = r.dot(d),
          m = s.clone().addScaledVector(d, tt),
          dx = Math.hypot(m.x - p.pos.x, m.z - p.pos.z),
          top = c.y + 0.16;
        if ((tt > 0 && tt < t && k === 0) || (tt > 0 && tt < t)) {
          if (p.alive && dx < 0.24 && m.y < top && m.y > p.pos.y) {
            p.damage(who.dmg * G.dif.dmg * dmg * (m.y > c.y - 0.1 ? ENEMY.headshot : 1), who);
            end = m;
            break;
          }
          if (m.distanceTo(c) < 1.6 && !who.whizzed) {
            who.whizzed = 1;
            G.audio.play('whiz', { pos: m, g: VOLUME.whiz, wet: 0.2 });
            p.shake(0.7);
          }
        }
      }
      if (!got) {
        end = s.clone().addScaledVector(d, 60);
        break;
      }
      const p = s.clone().addScaledVector(d, t),
        n = V();
      n.setComponent(h.ax, h.s);
      const b = boxes[h.i];
      Object.assign(hit, h);
      G.fx.impact(p, n, b.kind, d);
      end = p;
      if (who === 'player') G.squad.nearMiss(p);
      // thin boards, cardboard and partitions can be shot through
      const f = HOLLOW[b.kind];
      let ex = 1e9;
      for (let a = 0; a < 3; a++) {
        const c = d.getComponent(a);
        if (Math.abs(c) > 1e-6) ex = Math.min(ex, ((c > 0 ? b.b : b.a)[a] - p.getComponent(a)) / c);
      }
      if (!f || ex > 1.9) break;
      dmg *= f;
      if (dmg < 0.2) break;
      s.copy(p).addScaledVector(d, ex + 0.004);
      let xa = 0,
        m = 1e9;
      for (let a = 0; a < 3; a++) {
        const q = Math.min(Math.abs(s.getComponent(a) - b.a[a]), Math.abs(s.getComponent(a) - b.b[a]));
        if (q < m) {
          m = q;
          xa = a;
        }
      }
      const nn = V();
      nn.setComponent(xa, Math.sign(d.getComponent(xa)) || 1);
      hit.i = h.i;
      if (s.y > 0) G.fx.impact(s.clone(), nn, b.kind, d, true);
    }
    if (tracer && end) G.fx.tracer(o, end, who === 'player' ? 0.8 : 1.3);
  };
}
