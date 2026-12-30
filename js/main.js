// Entry point: creates the game context G, sizes the image, runs the loop
import * as THREE from 'three';
import { U } from './render/uniforms.js';
import { buildWorld } from './render/world.js';
import { Post } from './render/post.js';
import { puddleMap } from './render/puddles.js';
import { PLAYER_START } from './level.js';
import { clamp } from './util.js';
import { DIFFICULTY } from './config.js';
import { opt } from './settings.js';
import { Sound } from './audio.js';
import { FX } from './fx.js';
import { Gun } from './gun/gun.js';
import { Player } from './player.js';
import { Squad } from './enemies/squad.js';
import { setupBullets } from './bullets.js';
import { setupInput } from './input.js';
import { setupStates } from './states.js';
import { setupMenus, updateHud } from './ui.js';

const view = document.getElementById('view'),
  TEST = new URLSearchParams(location.search).has('test');
const renderer = new THREE.WebGLRenderer({
  canvas: view,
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
  explore: false,
  opt,
  get dif() {
    return DIFFICULTY[opt.dif] || DIFFICULTY.norm;
  },
};
window.G = G;
G.fx = new FX(scene, audio);
G.player = new Player(cam, G);
G.gun = new Gun(scene, G);
G.squad = new Squad(scene, G);
G.post = post;
G.fx.initMags(scene, G.gun.m.mag.geometry);

setupBullets(G);
G.inPuddle = puddleMap(renderer);
G.noise = (p, r) => G.squad.hear(p, r);
const input = setupInput(G, view, TEST);
setupStates(G, input, TEST);
setupMenus(G, () => {
  W = 0;
  resize();
});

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

// ---- loop ----
let hudT = 0;
G.step = (dt) => {
  U.uTime.value += dt;
  const play = G.state === 'play';
  input.update();
  if (play && G.player.alive) G.time += dt;
  if (play || G.state === 'end') {
    G.player.update(dt, G.inp);
    G.gun.update(dt, G.inp);
    G.squad.update(dt);
    G.fx.update(dt);
  } else if (G.state === 'menu') {
    const p = G.player,
      t = U.uTime.value;
    p.time += 0;
    p.aimYaw = PLAYER_START.yaw + Math.sin(t * 0.17) * 0.12;
    p.aimPitch = Math.sin(t * 0.23) * 0.02;
    p.update(dt, {});
    G.gun.update(dt, {});
    G.fx.update(dt);
    G.squad.pose(dt);
  }
  if (G.over > 0 && play && (G.over -= dt) <= 0) G.finish();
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
    updateHud(G);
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

G.restart();
if (!TEST) requestAnimationFrame(frame);
else G.step(0.016);
window.ready = 1;
