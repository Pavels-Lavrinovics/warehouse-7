// Plays whole fights with a simple bot, without rendering, and reports crashes and balance.
//
//   npm run test:bot                                  300 fights on every difficulty
//   npm run test:bot -- --fights 50 --difficulty hard
//   npm run test:bot -- --seed 42 --fights 1 --difficulty norm    replay one fight
//
// Fight number i uses seed + i, so a printed seed replays that exact fight as long as
// the game code is unchanged. Compare balance by win rate over many fights, not by seed.
// Exit code 1: page error, broken numbers, an enemy inside a wall, or an endless fight.
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const THREE_CDN = 'https://cdn.jsdelivr.net/npm/three@';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript' };
const DIFFICULTIES = ['easy', 'norm', 'hard'];

const { values } = parseArgs({
  options: {
    fights: { type: 'string', default: '300' },
    seed: { type: 'string', default: '1' },
    difficulty: { type: 'string' },
  },
});
const fights = Number(values.fights);
const firstSeed = Number(values.seed);
const difficulties = values.difficulty ? [values.difficulty] : DIFFICULTIES;
if (!Number.isInteger(fights) || fights < 1 || !Number.isInteger(firstSeed)) {
  throw new Error('--fights must be a positive integer and --seed an integer');
}
if (!difficulties.every((d) => DIFFICULTIES.includes(d))) {
  throw new Error(`--difficulty must be one of: ${DIFFICULTIES.join(', ')}`);
}

// Runs in the page. Returns the outcome of one fight.
async function playFight({ seed, difficulty }) {
  const { findPath } = await import('/js/enemies.js');
  const { ray, boxes } = await import('/js/level.js');
  const { G } = window;
  const STEP = 1 / 60;
  const TIME_LIMIT = 240; // seconds of game time

  // A seeded generator (mulberry32) replaces Math.random
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Clear what G.restart() leaves behind, so that a fight never depends on the previous one
  G.audio.play = () => {};
  G.audio.update = () => {};
  G.opt.dif = difficulty;
  G.state = 'play';
  for (const spring of [...Object.values(G.gun.sp), ...Object.values(G.player.sh)]) {
    spring.x = 0;
    spring.v = 0;
  }
  Object.assign(G.gun, { swayX: 0, swayY: 0, dry: 0, dead: 0, lockSnd: 0 });
  Object.assign(G.player, { acX: 0, acY: 0 });
  G.restart();

  const { player, gun, squad, inp } = G;
  const aimSpeed = seed % 2 ? 14 : 7; // every other bot aims faster
  const turn = (to) => Math.atan2(Math.sin(to - player.aimYaw), Math.cos(to - player.aimYaw));
  const result = { seed, time: 0, broken: 0, inWall: 0 };
  let route = [];
  let seenFor = 0;
  let stuckFor = 0;

  const visibleEnemy = () => {
    let best = null;
    let bestDistance = 32;
    for (const enemy of squad.list) {
      if (!enemy.alive) continue;
      const d = enemy.j[1].clone().sub(player.eye);
      const distance = d.length();
      d.divideScalar(distance);
      if (distance >= bestDistance) continue;
      const { x, y, z } = player.eye;
      if (ray(x, y, z, d.x, d.y, d.z, distance, true)) continue;
      best = enemy;
      bestDistance = distance;
    }
    return best;
  };

  while (result.time < TIME_LIMIT && player.alive && squad.down < squad.list.length) {
    result.time += STEP;
    inp.fwd = inp.sprint = inp.fire = inp.adsTest = false;

    const target = visibleEnemy();
    if (target) {
      route = []; // plan again after the fight, the bot may have been pushed aside
      seenFor += STEP;
      const d = target.j[1].clone().sub(player.eye);
      const yawError = turn(Math.atan2(-d.x, -d.z));
      const pitch = Math.atan2(d.y - 0.08, Math.hypot(d.x, d.z));
      const k = Math.min(1, aimSpeed * STEP);
      player.aimYaw += yawError * k + (Math.random() - 0.5) * 0.008;
      player.aimPitch += (pitch - player.aimPitch) * k;
      inp.adsTest = true;
      if (seenFor > 0.3 && Math.abs(yawError) < 0.03) inp.fire = result.time % 0.6 < 0.35;
      if (gun.ammo < 1) gun.reload();
    } else {
      seenFor = 0;
      if (!route.length) {
        const nearest = squad.list
          .filter((e) => e.alive)
          .sort((a, b) => a.pos.distanceTo(player.pos) - b.pos.distanceTo(player.pos))[0];
        route = (findPath(player.pos.x, player.pos.z, nearest.pos.x, nearest.pos.z) || []).slice(0, 2);
      }
      if (route.length) {
        const dx = route[0][0] - player.pos.x;
        const dz = route[0][1] - player.pos.z;
        if (Math.hypot(dx, dz) < 0.3) route.shift();
        else {
          player.aimYaw += turn(Math.atan2(-dx, -dz)) * 0.15;
          player.aimPitch *= 0.9;
          inp.fwd = true;
        }
      }
      if (gun.ammo < 12) gun.reload();
    }
    if (gun.mags < 2) gun.mags = 5; // running dry is not what this test is about

    const { x: fromX, z: fromZ } = player.pos;
    G.step(STEP);
    const moved = Math.hypot(player.pos.x - fromX, player.pos.z - fromZ);
    stuckFor = inp.fwd && moved < 0.005 ? stuckFor + STEP : 0;
    if (stuckFor > 1) {
      route = [];
      stuckFor = 0;
    }

    if (!Number.isFinite(player.eye.x + player.eye.y + player.eye.z)) result.broken++;
    for (const enemy of squad.list) {
      if (!enemy.j.every((p) => Number.isFinite(p.x + p.y + p.z))) result.broken++;
      if (!enemy.alive) continue;
      const { x, z } = enemy.pos;
      const inside = (b) =>
        !b.ghost && b.b[1] > 0.4 && b.a[1] < 1 && x > b.a[0] && x < b.b[0] && z > b.a[2] && z < b.b[2];
      if (boxes.some(inside)) result.inWall++;
    }
  }
  result.win = player.alive && squad.down === squad.list.length;
  result.endless = result.time >= TIME_LIMIT;
  result.down = squad.down;
  result.shots = G.shotsFired;
  return result;
}

const server = http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errors = [];
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
  page.on('pageerror', (e) => errors.push(e.message));
  // Three.js comes from node_modules, so the test needs no network
  await page.route(`${THREE_CDN}**`, (route) => {
    const file = route.request().url().slice(THREE_CDN.length).replace(/^[^/]+\//, '');
    return route.fulfill({ path: path.join(ROOT, 'node_modules/three', file), contentType: 'text/javascript' });
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/?test`);
  await page.waitForFunction('window.ready', null, { timeout: 60_000 });

  for (const difficulty of difficulties) {
    const results = [];
    for (let i = 0; i < fights; i++) {
      results.push(await page.evaluate(playFight, { seed: firstSeed + i, difficulty }));
    }
    const mean = (f) => results.reduce((sum, r) => sum + f(r), 0) / results.length;
    const win = mean((r) => (r.win ? 1 : 0));
    const margin = 1.96 * Math.sqrt((win * (1 - win)) / results.length);
    console.log(
      `${difficulty.padEnd(5)} wins ${(win * 100).toFixed(1)}% ±${(margin * 100).toFixed(1)}  ` +
        `enemies down ${mean((r) => r.down).toFixed(2)}  fight ${mean((r) => r.time).toFixed(1)} s  ` +
        `shots ${mean((r) => r.shots).toFixed(1)}  (${results.length} fights)`,
    );
    const bad = results.filter((r) => r.broken || r.inWall || r.endless);
    for (const r of bad.slice(0, 10)) console.log('  problem', JSON.stringify(r));
    if (bad.length) failed = true;
  }
} finally {
  await browser.close();
  server.close();
}
for (const message of errors.slice(0, 10)) console.log('page error:', message);
if (failed || errors.length) process.exitCode = 1;
else console.log('No crashes, broken numbers, enemies in walls or endless fights.');
