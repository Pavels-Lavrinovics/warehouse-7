// Pictures of the same places before and after a change, side by side.
//   npm run shots                          working tree against the last commit, every view
//   npm run shots -- --view floor,hall     some views, see views.mjs
//   npm run shots -- --ref main            against another commit
//   npm run shots -- --out /tmp/a.png      default: test/golden-actual/shots.png
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launchGame } from './harness.mjs';
import { VIEWS, goTo } from './views.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    ref: { type: 'string', default: 'HEAD' },
    view: { type: 'string', default: Object.keys(VIEWS).join() },
    out: { type: 'string', default: path.join(HERE, 'golden-actual', 'shots.png') },
  },
});
const views = args.view.split(',');
const unknown = views.filter((v) => !VIEWS[v]);
if (unknown.length) throw new Error(`Unknown view: ${unknown}. Known: ${Object.keys(VIEWS).join(', ')}`);

async function shoot(ref) {
  const game = await launchGame();
  try {
    const page = await game.openGame(null, { ref, viewport: { width: 1280, height: 720 } });
    await page.evaluate(() => {
      let s = 1;
      Math.random = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
      return window.G.begin(true).then(() => (window.G.god = true));
    });
    const out = {};
    for (const v of views) {
      await page.evaluate(goTo, VIEWS[v]);
      out[v] = await page.evaluate(() => {
        window.G.draw(1 / 60);
        return document.getElementById('view').toDataURL('image/jpeg', 0.93);
      });
    }
    if (game.errors.length) throw new Error(game.errors.join('\n'));
    return out;
  } finally {
    await game.close();
  }
}

const [before, after] = await Promise.all([shoot(args.ref), shoot()]);
const game = await launchGame();
const page = await game.openGame(null, { viewport: { width: 1800, height: 600 } });
const cell = (title, src) => `<div>${title}<br><img style="width:100%" src="${src}"></div>`;
await page.setContent(
  `<body style="margin:0;background:#111;color:#fff;font:16px sans-serif;display:grid;grid-template-columns:1fr 1fr;gap:4px">` +
    views.map((v) => cell(`${v}: ${args.ref}`, before[v]) + cell(`${v}: now`, after[v])).join(''),
);
await page.waitForFunction(() => [...document.images].every((i) => i.complete));
await mkdir(path.dirname(args.out), { recursive: true });
await page.screenshot({ path: args.out, fullPage: true });
await game.close();
console.log(args.out);
