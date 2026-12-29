// What a frame costs on the real graphics card. Run it alone: other work on the computer spoils the numbers.
//   npm run gpu                     cost of the parts of the picture in several views
//   npm run gpu -- --ref HEAD       whole frame, that commit against the working tree
//   npm run gpu -- --view floor     some views, see views.mjs
// A part costs what the frame loses when that part is switched off, so the parts do not add up exactly.
import { parseArgs } from 'node:util';
import { launchGame } from './harness.mjs';
import { VIEWS, goTo } from './views.mjs';

const { values: args } = parseArgs({
  options: { ref: { type: 'string' }, view: { type: 'string', default: 'hall,floor,crates' } },
});
const views = args.view.split(',');
const ROUNDS = 3;

const game = await launchGame({ gpu: true });
const open = async (ref) => {
  // 1080 lines, the most the game draws
  const page = await game.openGame(null, { ref, viewport: { width: 1920, height: 1080 } });
  await page.evaluate(async () => {
    const { G } = window;
    G.opt.q = 'high';
    dispatchEvent(new Event('resize'));
    await G.begin(true);
    G.god = true;
    const gl = G.post.r.getContext(),
      px = new Uint8Array(4),
      sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    window.time = (fn, n = 60) => {
      for (let i = 0; i < 5; i++) fn();
      sync();
      const t = performance.now();
      for (let i = 0; i < n; i++) fn();
      sync();
      return (performance.now() - t) / n;
    };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    window.card = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown card';
  });
  return page;
};
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const ms = (x) => x.toFixed(2).padStart(6);

// Runs in the page. A part is always timed inside a whole frame: a pass repeated on its own is wrong,
// because the card throws away pictures that nobody looks at. The full frame is timed right before
// each part, so slow drifts cancel out.
const parts = () => {
  const { G, time } = window,
    { post, scene } = G,
    { width, height } = post.main,
    out = {},
    frame = () => G.draw(1 / 60),
    without = (off, on) => {
      const full = time(frame, 40);
      off();
      const rest = time(frame, 40);
      on();
      return full - rest;
    },
    // a pass with the same target but almost no work
    plain = post.up.clone();
  plain.fragmentShader = 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor=texture2D(t,vUv); }';
  plain.uniforms = { t: { value: null } };
  const swap = (names) => {
    const kept = names.map((n) => post[n]);
    return without(
      () =>
        names.forEach((n) => {
          const m = plain.clone();
          m.uniforms = { ...post[n].uniforms, t: post[n].uniforms.t ?? post[n].uniforms.tC };
          post[n] = m;
        }),
      () => names.forEach((n, i) => (post[n] = kept[i])),
    );
  };
  const hide = (list) =>
    without(
      () => list.forEach((o) => (o.visible = false)),
      () => list.forEach((o) => (o.visible = true)),
    );
  out['whole frame'] = time(frame);
  out['game logic (processor)'] = time(() => G.step(1 / 60));
  out['lens and colours'] = swap(['fin']);
  out['bloom'] = swap(['down', 'up']);
  out['antialiasing'] = without(
    () => post.size(width, height, 0),
    () => post.size(width, height),
  );
  const groups = {};
  scene.children.forEach((o) => o.visible && (groups[o.name || 'other'] ??= []).push(o));
  out['whole scene'] = hide(Object.values(groups).flat());
  for (const k in groups) out[`  ${k}`] = hide(groups[k]);
  return out;
};

try {
  const now = await open();
  console.log(await now.evaluate('window.card'), await now.evaluate('`${view.width}x${view.height}`'));
  const old = args.ref && (await open(args.ref));
  for (const v of views) {
    await now.evaluate(goTo, VIEWS[v]);
    if (old) {
      await old.evaluate(goTo, VIEWS[v]);
      const a = [],
        b = [],
        run = (page) => page.evaluate(() => window.time(() => window.G.draw(1 / 60)));
      for (let i = 0; i < ROUNDS; i++) {
        a.push(await run(old));
        b.push(await run(now));
      }
      console.log(`${v.padEnd(12)} ${args.ref} ${ms(median(a))} ms   now ${ms(median(b))} ms`);
      continue;
    }
    const all = {};
    for (let i = 0; i < ROUNDS; i++) {
      const o = await now.evaluate(parts);
      for (const k in o) (all[k] ??= []).push(o[k]);
    }
    console.log(`\n${v}, ms`);
    for (const k in all) console.log(`  ${k.padEnd(24)} ${ms(median(all[k]))}`);
  }
  if (game.errors.length) throw new Error(game.errors.join('\n'));
} finally {
  await game.close();
}
