import * as THREE from 'three';
import { U } from './render/uniforms.js';
import { buildWorld } from './render/world.js';
import { Post } from './render/post.js';
import { boxes, ray, hit, K } from './level.js';
import { V, clamp } from './util.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { Gun, CAP } from './gun.js';
import { Player } from './player.js';
import { Squad } from './enemies/squad.js';

const $ = (id) => document.getElementById(id),
  TEST = new URLSearchParams(location.search).has('test');
let save = {};
try {
  save = JSON.parse(localStorage.getItem('sklad7') || '{}');
} catch {}
const opt = { sens: 1, vol: 0.8, q: 'auto', dif: 'norm', ...save };
const store = () => {
  try {
    localStorage.setItem('sklad7', JSON.stringify(opt));
  } catch {}
};

const DIF = {
  easy: { aim: 1.6, react: 1.7, dmg: 0.7 },
  norm: { aim: 1, react: 1, dmg: 1 },
  hard: { aim: 0.65, react: 0.6, dmg: 1.35 },
};
const renderer = new THREE.WebGLRenderer({
  canvas: $('view'),
  antialias: false,
  alpha: false,
  powerPreference: 'high-performance',
  depth: false,
  stencil: false,
});
renderer.autoClear = false;
renderer.info.autoReset = false;
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(80, 1.6, 0.03, 130);
cam.rotation.order = 'YXZ';
buildWorld(scene);
const post = new Post(renderer),
  audio = new Sound();
const G = {
  scene,
  cam,
  audio,
  shotsFired: 0,
  hits: 0,
  time: 0,
  state: 'menu',
  god: false,
  get dif() {
    return DIF[opt.dif] || DIF.norm;
  },
};
window.G = G;
G.fx = new FX(scene, audio);
G.player = new Player(cam, G);
G.gun = new Gun(scene, G);
G.squad = new Squad(scene, G);
G.post = post;
G.fx.initMags(scene, G.gun.m.mag.geometry);

// ---- image size: internal resolution is capped and drops when the frame rate does ----
const QS = { low: 620, mid: 800, high: 1080 };
let dyn = 0.92,
  W = 0,
  Hh = 0;
function resize() {
  const w = innerWidth,
    h = innerHeight,
    dpr = Math.min(devicePixelRatio || 1, 2),
    cap = opt.q === 'auto' ? 960 * dyn : QS[opt.q] || 900,
    s = Math.min(dpr, cap / h);
  const a = Math.max(320, Math.round(w * s)),
    b = Math.max(200, Math.round(h * s));
  if (a === W && b === Hh) return;
  W = a;
  Hh = b;
  renderer.setPixelRatio(1);
  renderer.setSize(a, b, false);
  post.size(a, b, opt.q === 'low' ? 2 : 4);
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---- bullets ----
G.sightDist = (o, d) => {
  let t = ray(o.x, o.y, o.z, d.x, d.y, d.z, 80, true) ? hit.t : 60;
  const e = G.squad.hitTest(o, d, t);
  return e ? e.t : t;
};
const HOLLOW = { [K.WOOD]: 0.55, [K.CARD]: 0.8, [K.PLASTER]: 0.6 };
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
          p.damage(who.dmg * G.dif.dmg * dmg * (m.y > c.y - 0.1 ? 1.7 : 1), who);
          end = m;
          break;
        }
        if (m.distanceTo(c) < 1.6 && !who.whizzed) {
          who.whizzed = 1;
          audio.play('whiz', { pos: m, g: 1.5, wet: 0.2 });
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
G.noise = (p, r) => G.squad.hear(p, r);

// ---- controls ----
const inp = (G.inp = {
  fire: false,
  ads: false,
  adsT: false,
  fwd: false,
  back: false,
  left: false,
  right: false,
  sprint: false,
  crouch: false,
  leanL: false,
  leanR: false,
  jump: false,
});
const map = {
  KeyW: 'fwd',
  ArrowUp: 'fwd',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyQ: 'leanL',
  KeyE: 'leanR',
};
let locked = false,
  free = false,
  mdown = false;
addEventListener('keydown', (e) => {
  if (G.state !== 'play') {
    if (e.code === 'KeyR' && G.state === 'end') begin(true);
    return;
  }
  if (e.metaKey || e.ctrlKey) return;
  if (/Space|Arrow|Tab/.test(e.code)) e.preventDefault();
  if (map[e.code]) {
    inp[map[e.code]] = true;
    return;
  }
  if (e.repeat) return;
  if (e.code === 'KeyR') G.player.alive ? G.gun.reload() : begin(true);
  if (!G.player.alive) return;
  if (e.code === 'KeyC') inp.crouch = !inp.crouch;
  if (e.code === 'KeyF') inp.adsT = !inp.adsT;
  if (e.code === 'KeyV') G.gun.mode();
  if (e.code === 'KeyT') {
    G.gun.torch = !G.gun.torch;
    audio.play('click', { g: 0.4 });
  }
  if (e.code === 'Space') {
    if (inp.crouch) inp.crouch = false;
    else inp.jump = true;
  }
  if (e.code === 'Escape' && free) pause();
  if (e.code === 'KeyP') {
    document.exitPointerLock?.();
    pause();
  }
});
addEventListener('keyup', (e) => {
  if (map[e.code]) inp[map[e.code]] = false;
});
const release = () => {
  for (const k in inp) if (!/crouch|adsT/.test(k)) inp[k] = false;
  mdown = false;
};
addEventListener('blur', () => {
  release();
  if (G.state === 'play' && !TEST) pause();
});
document.addEventListener('mousedown', (e) => {
  if (G.state !== 'play') return;
  e.preventDefault();
  if (e.button === 0) inp.fire = true;
  if (e.button === 2) mdown = true;
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) inp.fire = false;
  if (e.button === 2) mdown = false;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mousemove', (e) => {
  if (G.state !== 'play' || !(locked || free)) return;
  const x = clamp(e.movementX, -250, 250),
    y = clamp(e.movementY, -250, 250);
  G.player.look(x, y, 0.00185 * opt.sens * (1 - 0.42 * G.gun.ads));
});
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('view');
  if (locked) free = false;
  else if (G.state === 'play' && !free && !TEST) pause();
});

// ---- states ----
const show = (s) => {
  G.state = s;
  document.body.dataset.s = s;
};
async function begin(fresh) {
  audio.start();
  audio.setVol(opt.vol);
  if (fresh) restart();
  show('play');
  release();
  if (TEST) return;
  try {
    const p = $('view').requestPointerLock({ unadjustedMovement: true });
    if (p?.then) await p;
  } catch {
    try {
      const p = $('view').requestPointerLock();
      if (p?.then) await p;
    } catch {
      free = true;
    }
  }
}
function pause() {
  if (G.state !== 'play') return;
  show('pause');
  release();
  audio.c?.suspend();
}
function restart() {
  G.fx.reset();
  G.player.reset();
  G.gun.reset();
  G.squad.reset();
  Object.assign(G, { shotsFired: 0, hits: 0, time: 0, over: 0 });
  inp.crouch = inp.adsT = false;
  post.first = true;
}
G.restart = restart;
G.begin = begin;
const stats = () => {
  const m = (G.time / 60) | 0,
    s = (G.time % 60) | 0;
  $('stat').innerHTML = [
    ['Neutralised', `${G.squad.down} of ${G.squad.list.length}`],
    ['Time', `${m}:${String(s).padStart(2, '0')}`],
    ['Shots fired', G.shotsFired],
    ['Accuracy', G.shotsFired ? Math.round((G.hits / G.shotsFired) * 100) + '%' : '0%'],
  ]
    .map((r) => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`)
    .join('');
};
G.onDeath = () => {
  G.over = 3.2;
  G.win = false;
};
G.onClear = () => {
  G.over = 2.6;
  G.win = true;
};
function finish() {
  $('res').textContent = G.win ? 'Building clear' : 'Officer not responding';
  $('sub').textContent = G.win
    ? 'Recording stopped, every room checked.'
    : 'The camera is still recording. You can start over.';
  stats();
  show('end');
  document.exitPointerLock?.();
  free = false;
}
$('go').onclick = () => begin(true);
$('res2').onclick = () => {
  audio.c?.resume();
  begin(false);
};
$('again').onclick = () => begin(true);
$('again2').onclick = () => begin(true);
for (const [id, k] of [
  ['sens', 'sens'],
  ['vol', 'vol'],
]) {
  $(id).value = opt[k];
  $(id).oninput = (e) => {
    opt[k] = +e.target.value;
    if (k === 'vol') audio.setVol(opt.vol);
    store();
  };
}
$('q').value = opt.q;
$('q').onchange = (e) => {
  opt.q = e.target.value;
  store();
  W = 0;
  resize();
};

$('dif').value = opt.dif;
$('dif').onchange = (e) => {
  opt.dif = e.target.value;
  store();
};
G.opt = opt;

// ---- loop ----
const t0 = Date.now(),
  pad = (n) => String(n).padStart(2, '0');
let hudT = 0;
function hud() {
  const d = new Date(),
    g = G.gun;
  $('clock').textContent =
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const n = g.ammo + (g.chamber ? 1 : 0);
  $('ammo').textContent = g.rl && !g.rl.f.done ? 'reloading' : n === 0 ? 'empty' : n;
  $('mags').textContent = `mags ${g.mags}  ${g.auto ? 'auto' : 'semi'}`;
  $('am').style.opacity = g.hud > 0 || n < 9 || g.rl ? 1 : 0.38;
  $('left').textContent = `targets ${G.squad.list.length - G.squad.down}`;
}
G.step = (dt) => {
  U.uTime.value += dt;
  const play = G.state === 'play';
  inp.ads = mdown || inp.adsT || !!inp.adsTest;
  if (play && G.player.alive) G.time += dt;
  if (play || G.state === 'end') {
    G.player.update(dt, inp);
    G.gun.update(dt, inp);
    G.squad.update(dt);
    G.fx.update(dt);
  } else if (G.state === 'menu') {
    const p = G.player,
      t = U.uTime.value;
    p.time += 0;
    p.aimYaw = -Math.PI / 2 + 0.35 + Math.sin(t * 0.17) * 0.12;
    p.aimPitch = Math.sin(t * 0.23) * 0.02;
    p.update(dt, {});
    G.gun.update(dt, {});
    G.fx.update(dt);
    G.squad.pose(dt);
  }
  if (G.over > 0 && play && (G.over -= dt) <= 0) finish();
  audio.update(dt, G.player.eye, G.player.camYaw, clamp(G.player.hurt * 1.1, 0, 1));
  const f = post.fin.uniforms,
    p = G.player,
    vf = (cam.fov * Math.PI) / 180,
    sh = Math.min(dt, 1 / 45) * 0.55;
  f.vel.value.set(clamp((-p.vyaw * sh) / (vf * cam.aspect), -0.09, 0.09), clamp((-p.vpitch * sh) / vf, -0.09, 0.09));
  f.roll.value = clamp((p.vroll || 0) * sh, -0.1, 0.1);
  f.time.value = (f.time.value + dt) % 97;
  f.hurt.value = p.hurt;
  f.glitch.value = p.glitch;
  f.flash.value = G.gun.kick;
  f.dead.value = 0;
  if ((hudT -= dt) < 0) {
    hudT = 0.08;
    hud();
  }
};
G.draw = (dt) => {
  renderer.info.reset();
  post.render(scene, cam, dt);
};
let last = 0,
  acc = 0,
  cnt = 0,
  bad = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const raw = (t - last) / 1000;
  last = t;
  if (raw > 0.5) return;
  const dt = Math.min(raw, 0.05);
  if (G.state === 'pause') return;
  G.step(dt);
  G.draw(dt);
  acc += raw;
  if (++cnt === 60) {
    const a = acc / 60;
    acc = cnt = 0;
    bad = a > 1 / 50 ? bad + 1 : 0;
    if (opt.q === 'auto' && bad >= 2 && dyn > 0.55) {
      dyn -= 0.12;
      bad = 0;
      resize();
    }
  }
}
restart();
show('menu');
if (!TEST) requestAnimationFrame(frame);
else G.step(0.016);
window.ready = 1;
