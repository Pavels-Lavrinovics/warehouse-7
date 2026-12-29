// Proves that a refactoring changes nothing: replays fixed scenes with seeded randomness and
// compares pictures, game state, sound calls and synthesised sounds with the saved reference.
//
//   npm run test:golden                       compare with test/golden
//   npm run test:golden -- --scene gun        only one scene
//   npm run test:golden -- --update           save a new reference, only for intended changes
//
// Git stores the states and picture hashes. The reference pictures themselves are large, so they
// stay on the machine that ran --update; without them a mismatch is still found, but not drawn.
// On a mismatch the new pictures and difference masks go to test/golden-actual.
// Software rendering repeats exactly on one machine. Another CPU or Chromium version may differ
// slightly: check out the commit before the change and run --update there first.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launchGame } from './harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REFERENCE = path.join(HERE, 'golden');
const ACTUAL = path.join(HERE, 'golden-actual');
const PARALLEL = 4; // browsers; pages of one browser would share a single rendering process
const SCENES = ['combat', 'gun', 'tour', 'kill', 'move', 'death', 'win', 'menu', 'sounds'];

const { values } = parseArgs({ options: { update: { type: 'boolean' }, scene: { type: 'string' } } });
if (values.scene && !SCENES.includes(values.scene)) throw new Error(`--scene must be one of: ${SCENES.join(', ')}`);
const scenes = values.scene ? [values.scene] : SCENES;

// Runs in the page before the game loads
function seedRandom() {
  let state = 1;
  window.randomCalls = 0;
  window.seed = (n) => {
    state = n >>> 0;
    window.randomCalls = 0;
  };
  // mulberry32
  Math.random = () => {
    window.randomCalls++;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // The sample rate must not depend on the audio device
  const { AudioContext } = window;
  window.AudioContext = class extends AudioContext {
    constructor() {
      super({ sampleRate: 48000 });
    }
  };
}

// Runs in the page. Plays one scene and returns its checkpoints.
async function playScene(name) {
  const { G } = window;
  const canvas = document.getElementById('view');
  const checkpoints = [];
  let sounds = [];
  const round = (x) => (typeof x === 'number' ? (Number.isFinite(x) ? Math.round(x * 1e6) / 1e6 + 0 : String(x)) : x);
  const list = (...xs) => xs.map(round).join(' ');
  const vec = (v) => list(...v.toArray().slice(0, 4));

  // Dust is placed while the page loads, when Three.js also draws random ids for every object it
  // creates. Place it again so that creating objects in another order does not count as a change.
  window.seed(1);
  G.scene.traverse((o) => {
    if (!o.isPoints) return;
    const { position } = o.geometry.attributes;
    for (let i = 0; i < position.array.length; i++) position.array[i] = Math.random();
    position.needsUpdate = true;
  });

  const startAudio = G.audio.start.bind(G.audio);
  G.audio.start = () => {};
  G.audio.play = (sound, o = {}) => {
    const { pos, ...rest } = o;
    const options = Object.keys(rest)
      .sort()
      .map((k) => `${k}=${round(rest[k])}`);
    sounds.push([sound, pos ? `at ${list(pos.x, pos.y, pos.z)}` : '', ...options].filter(Boolean).join(' '));
  };

  const text = (id) => document.getElementById(id).textContent;
  const snapshot = () => {
    const { player: p, gun, squad, fx } = G;
    return {
      screen: `${G.state} | ${document.body.dataset.s} | ${text('ammo')} | ${text('mags')} | ${text('left')}`,
      result: `${text('res')} | ${text('sub')} | ${text('stat')}`,
      random: window.randomCalls,
      shots: list(G.shotsFired, G.hits, G.time),
      camera: `${vec(G.cam.position)} / ${vec(G.cam.quaternion)}`,
      player: `${vec(p.pos)} / ${vec(p.vel)} / ${list(p.hp, p.alive, p.aimYaw, p.aimPitch, p.crouch, p.lean, p.hurt)}`,
      gun: `${vec(gun.pos)} / ${vec(gun.q)} / ${list(gun.ammo, gun.chamber, gun.mags, gun.auto, gun.ads, gun.heat)}`,
      effects: list(...[fx.p, fx.shells.L, fx.chunks.L, fx.splint.L, fx.mags.L, fx.rifles.L].map((l) => l.length)),
      enemies: squad.list.map(
        (e) => `${list(e.st, e.alive, e.hp, e.yaw, e.mag, e.plan?.s ?? '-')} / ${e.j.map(vec).join(', ')}`,
      ),
    };
  };
  const step = (frames, each) => {
    for (let i = 0; i < frames; i++) {
      each?.(i);
      G.step(1 / 60);
    }
  };
  const save = (label, picture = true) => {
    const checkpoint = { label, state: { ...snapshot(), sounds } };
    sounds = [];
    if (picture) {
      G.draw(5); // long enough for the auto exposure to settle
      checkpoint.picture = canvas.toDataURL('image/png').split(',')[1];
    }
    checkpoints.push(checkpoint);
  };
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));
  const press = (code) => {
    key('keydown', code);
    key('keyup', code);
  };
  const mouse = (type, button) => document.dispatchEvent(new MouseEvent(type, { button, cancelable: true }));
  const place = (x, z, yaw, pitch = 0) => {
    G.player.pos.set(x, 0, z);
    G.player.vel.set(0, 0, 0);
    Object.assign(G.player, { aimYaw: yaw, camYaw: yaw, aimPitch: pitch, camPitch: pitch });
  };
  const aimAt = (point) => {
    const d = point.clone().sub(G.player.eye);
    G.player.aimYaw = Math.atan2(-d.x, -d.z);
    G.player.aimPitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  };
  const start = async (god = true) => {
    await G.begin(true);
    G.god = god;
  };
  const { PI } = Math;

  const play = {
    async menu() {
      G.restart();
      step(30);
      save('menu');
    },
    // Every part of the level, so that wrong geometry, materials or light show up
    async tour() {
      await start();
      const views = {
        spawn: [-17.6, 12.2, -PI / 2 + 0.35],
        gate: [-10, 0, PI / 2],
        container: [-14, -4, -0.6],
        racks: [3.5, -4, 0.1],
        skylight: [2.5, 6, 0, 0.9],
        'east-hall': [-1, 7, -PI / 2],
        forklift: [11, 5.5, -0.8],
        office: [12, -6.5, -1.2],
      };
      for (const [label, view] of Object.entries(views)) {
        place(...view);
        step(20);
        save(label);
      }
      press('KeyT');
      step(10);
      save('office-flashlight');
    },
    async move() {
      await start();
      key('keydown', 'KeyW');
      step(40);
      save('walk');
      key('keydown', 'ShiftLeft');
      step(60);
      save('sprint');
      key('keyup', 'ShiftLeft');
      key('keyup', 'KeyW');
      press('Space');
      step(12);
      save('jump', false);
      step(50);
      press('KeyC');
      key('keydown', 'KeyE');
      step(40);
      save('crouch-lean');
      key('keyup', 'KeyE');
      key('keydown', 'KeyA');
      step(1);
      G.player.look(300, -80, 0.00185);
      step(20);
      save('strafe-look', false);
    },
    async gun() {
      await start();
      place(-11, 8.4, PI * 0.8);
      step(20);
      mouse('mousedown', 0);
      step(1);
      save('flash');
      step(29);
      save('burst');
      mouse('mouseup', 0);
      step(20);
      save('marks');
      press('KeyR');
      step(65);
      save('reload');
      step(100);
      save('reloaded', false);
      press('KeyV');
      mouse('mousedown', 2);
      step(30);
      mouse('mousedown', 0);
      step(20);
      mouse('mouseup', 0);
      save('aim-semi');
      press('KeyV');
      mouse('mousedown', 0);
      step(170);
      save('empty');
      mouse('mouseup', 0);
      mouse('mouseup', 2);
      press('KeyR');
      step(40);
      save('reload-empty');
      step(160);
      save('end');
    },
    // One enemy in front of the player, close enough to judge the body and the ragdoll
    async kill() {
      await start();
      const [enemy] = G.squad.list;
      place(-11, 4.6, PI / 2);
      enemy.pos.set(-14, 0, 4.6);
      enemy.yaw = -PI / 2;
      step(25);
      save('enemy');
      mouse('mousedown', 0);
      step(25, () => enemy.alive && aimAt(enemy.j[1]));
      mouse('mouseup', 0);
      save('hit');
      step(150, () => aimAt(enemy.j[0]));
      save('body');
    },
    // A long fight with the whole squad: navigation, cover, suppression, shots through boards
    async combat() {
      await start();
      place(-1.5, 3.5, -PI / 2);
      G.noise(G.player.pos, 60);
      for (let second = 1; second <= 20; second++) {
        step(60, (i) => {
          const targets = G.squad.list.filter((e) => e.alive && e.st === 'combat');
          const distance = (e) => e.pos.distanceTo(G.player.pos);
          const target = targets.sort((a, b) => distance(a) - distance(b))[0];
          if (target) aimAt(target.j[1]);
          G.inp.fire = !!target && second % 3 === 0 && i < 12;
          if (G.gun.ammo < 1) G.gun.reload();
        });
        save(`second-${String(second).padStart(2, '0')}`, second % 5 === 0);
      }
    },
    async death() {
      await start(false);
      place(-11, 4.6, PI / 2);
      step(10);
      G.player.damage(60, G.squad.list[0]);
      step(6);
      save('wounded');
      G.player.damage(60, G.squad.list[0]);
      step(30);
      save('falling');
      step(200);
      save('end');
    },
    async win() {
      await start();
      step(10);
      const direction = G.cam.position.clone().set(0, 0, -1);
      for (const e of G.squad.list) G.squad.damage({ e, part: 'head' }, direction, e.j[2].clone(), 1);
      step(200);
      save('end', false);
    },
    // The sounds themselves: a checksum of every synthesised buffer
    async sounds() {
      window.seed(1);
      startAudio();
      const checksums = {};
      for (const [sound, buffers] of Object.entries(G.audio.b)) {
        checksums[sound] = buffers.map((b) => {
          let sum = 0;
          for (const byte of new Uint8Array(b.getChannelData(0).buffer)) sum = (Math.imul(sum, 31) + byte) >>> 0;
          return `${b.length} ${sum}`;
        });
      }
      checkpoints.push({ label: 'buffers', state: checksums });
    },
  };
  window.seed(1);
  await play[name]();
  return checkpoints;
}

// Runs in the page. Counts differing pixels and draws them in white on black.
async function comparePictures([a, b]) {
  const read = async (base64) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, image.width, image.height);
  };
  const [p, q] = [await read(a), await read(b)];
  if (p.width !== q.width || p.height !== q.height) return { summary: 'different size' };
  const canvas = Object.assign(document.createElement('canvas'), { width: p.width, height: p.height });
  const context = canvas.getContext('2d');
  const mask = context.createImageData(p.width, p.height);
  let pixels = 0;
  let largest = 0;
  for (let i = 0; i < p.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((c) => Math.abs(p.data[i + c] - q.data[i + c])));
    if (d) pixels++;
    largest = Math.max(largest, d);
    mask.data.fill(d ? 255 : 0, i, i + 3);
    mask.data[i + 3] = 255;
  }
  context.putImageData(mask, 0, 0);
  const share = ((pixels / (p.width * p.height)) * 100).toFixed(2);
  return {
    summary: pixels ? `${share}% of pixels differ, by up to ${largest} of 255` : null,
    mask: canvas.toDataURL('image/png').split(',')[1],
  };
}

function firstDifference(expected, actual, at = '') {
  if (expected === actual) return null;
  if (expected && actual && typeof expected === 'object' && typeof actual === 'object') {
    for (const k of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
      const d = firstDifference(expected[k], actual[k], at ? `${at}.${k}` : k);
      if (d) return d;
    }
    return null;
  }
  const short = (v) => String(v).slice(0, 160);
  return `${at}\n      expected ${short(expected)}\n      actual   ${short(actual)}`;
}

const hash = (picture) => createHash('sha256').update(picture).digest('hex').slice(0, 16);
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
let problems = 0;
const errors = [];

async function runScene(scene, { version, openGame }) {
  const platform = `${process.platform} ${process.arch}, Chromium ${version}`;
  const lines = [];
  const report = (message) => {
    problems++;
    lines.push(`  ${message}`);
  };
  const file = path.join(REFERENCE, `${scene}.json`);
  const page = await openGame(seedRandom);
  const checkpoints = await page.evaluate(playScene, scene);
  const states = Object.fromEntries(checkpoints.map((c) => [c.label, c.state]));
  const pictures = Object.fromEntries(checkpoints.filter((c) => c.picture).map((c) => [c.label, hash(c.picture)]));
  lines.push(`${scene}: ${checkpoints.length} checkpoints`);

  if (values.update) {
    await writeFile(file, `${JSON.stringify({ platform, pictures, states }, null, 1)}\n`);
    for (const { label, picture } of checkpoints) {
      if (picture) await writeFile(path.join(REFERENCE, `${scene}-${label}.png`), picture, 'base64');
    }
  } else {
    const reference = await readJson(file);
    if (reference.platform !== platform) {
      lines.push(`  note: the reference was made on ${reference.platform}, this is ${platform}`);
    }
    for (const label of Object.keys(reference.states)) if (!states[label]) report(`${label}: missing`);
    // Later states follow from the first one that differs, so only that one is printed
    for (const [label, state] of Object.entries(states)) {
      const d = firstDifference(reference.states[label], state);
      if (!d) continue;
      report(`${label}: state differs at ${d}`);
      break;
    }
    for (const { label, picture } of checkpoints) {
      if (!picture) continue;
      const name = `${scene}-${label}`;
      if (reference.pictures[label] === pictures[label]) continue;
      await writeFile(path.join(ACTUAL, `${name}.png`), picture, 'base64');
      const expected = await readFile(path.join(REFERENCE, `${name}.png`), 'base64').catch(() => null);
      if (!expected || hash(expected) !== reference.pictures[label]) {
        report(`${label}: picture differs (no matching reference picture on this machine to compare with)`);
        continue;
      }
      const { summary, mask } = await page.evaluate(comparePictures, [expected, picture]);
      report(`${label}: ${summary ?? 'same pixels, different PNG encoding'}`);
      if (mask) await writeFile(path.join(ACTUAL, `${name}-diff.png`), mask, 'base64');
    }
  }
  await page.close();
  console.log(lines.join('\n'));
}

await rm(ACTUAL, { recursive: true, force: true });
await mkdir(values.update ? REFERENCE : ACTUAL, { recursive: true });
const queue = [...scenes];
const worker = async () => {
  const game = await launchGame();
  try {
    while (queue.length) await runScene(queue.shift(), game);
  } finally {
    await game.close();
    errors.push(...game.errors);
  }
};
await Promise.all(Array.from({ length: Math.min(PARALLEL, scenes.length) }, worker));
problems += errors.length;
for (const message of errors.slice(0, 10)) console.log(`page error: ${message}`);
if (problems) {
  console.log(`\n${problems} problem(s).${values.update ? '' : ' Pictures are in test/golden-actual.'}`);
  process.exitCode = 1;
} else {
  console.log(values.update ? '\nReference saved.' : '\nNothing changed.');
}
