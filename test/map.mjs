// The warehouse from above, without the roof and divided into blocks (see blockAt in js/level.js).
//   npm run map                             default: test/golden-actual/map.png
//   npm run map -- --mark 7.4,10.4          marks a place; several: --mark 7.4,10.4 --mark -12,0
//   npm run map -- --out /tmp/map.png
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launchGame } from './harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { values: args } = parseArgs({
  options: {
    mark: { type: 'string', multiple: true, default: [] },
    out: { type: 'string', default: path.join(HERE, 'golden-actual', 'map.png') },
  },
});
const marks = args.mark.map((m) => m.split(',').map(Number));
if (marks.some((m) => m.length !== 2 || m.some(Number.isNaN))) throw new Error('--mark needs x,z');

const game = await launchGame({ gpu: true });
try {
  const page = await game.openGame();
  const url = await page.evaluate(async (marks) => {
    const T = await import('three'),
      { boxes, blockAt, BLOCK, K, ROOM, OFFICE } = await import('/js/level.js'),
      { G } = window,
      PX = 44, // pixels in a metre
      X = ROOM.x + 1,
      Z = ROOM.z + 1,
      w = 2 * X * PX,
      h = 2 * Z * PX;
    await G.begin(true, true);
    G.draw(1 / 60);
    // from just below the ceiling of the office, so roofs and upper walls are cut off
    const cam = new T.OrthographicCamera(-X, X, Z, -Z, 0.01, 20);
    cam.position.set(0, OFFICE.h - 0.05, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const r = G.post.r,
      target = new T.WebGLRenderTarget(w, h, { type: T.FloatType }),
      px = new Float32Array(w * h * 4);
    r.setRenderTarget(target);
    r.clear();
    r.render(G.scene, cam);
    r.readRenderTargetPixels(target, 0, 0, w, h, px);
    r.setRenderTarget(null);

    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }),
      c = canvas.getContext('2d'),
      img = c.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const from = ((h - 1 - y) * w + x) * 4,
          to = (y * w + x) * 4;
        for (let k = 0; k < 3; k++) img.data[to + k] = 255 * Math.min(1, 3 * px[from + k]) ** 0.45;
        img.data[to + 3] = 255;
      }
    c.putImageData(img, 0, 0);
    const at = (x, z) => [(x + X) * PX, (z + Z) * PX];

    // walls and columns are cut open, so fill them; gaps are doors
    c.fillStyle = '#101214';
    for (const b of boxes)
      if (
        [K.BRICK, K.PLASTER, K.CONCRETE].includes(b.kind) &&
        b.a[1] < 0.5 &&
        (b.b[1] > OFFICE.h - 0.05 || b.kind === K.PLASTER)
      )
        c.fillRect(...at(b.a[0], b.a[2]), (b.b[0] - b.a[0]) * PX, (b.b[2] - b.a[2]) * PX);

    c.strokeStyle = 'rgba(255,220,90,.75)';
    c.lineWidth = 2;
    c.beginPath();
    for (let x = -ROOM.x; x <= ROOM.x; x += BLOCK) {
      c.moveTo(...at(x, -ROOM.z));
      c.lineTo(...at(x, ROOM.z));
    }
    for (let z = -Math.floor(ROOM.z / BLOCK) * BLOCK; z <= ROOM.z; z += BLOCK) {
      c.moveTo(...at(-ROOM.x, z));
      c.lineTo(...at(ROOM.x, z));
    }
    c.stroke();
    const text = (s, x, y, size, color) => {
      c.font = `bold ${size}px sans-serif`;
      c.lineWidth = size / 5;
      c.strokeStyle = 'rgba(0,0,0,.8)';
      c.strokeText(s, x, y);
      c.fillStyle = color;
      c.fillText(s, x, y);
    };
    c.textBaseline = 'top';
    for (let x = -ROOM.x; x < ROOM.x; x += BLOCK)
      for (let z = -Math.ceil(ROOM.z / BLOCK) * BLOCK; z < ROOM.z; z += BLOCK) {
        const [u, v] = at(x, Math.max(z, -ROOM.z));
        text(blockAt(x + 0.1, z + 0.1), u + 8, v + 8, 30, '#ffdc5a');
      }
    marks.forEach(([x, z], i) => {
      const [u, v] = at(x, z);
      c.beginPath();
      c.arc(u, v, 20, 0, 7);
      c.lineWidth = 6;
      c.strokeStyle = '#ff3b30';
      c.stroke();
      text(`${i + 1}`, u + 26, v - 18, 36, '#ff3b30');
    });
    return canvas.toDataURL('image/png');
  }, marks);
  if (game.errors.length) throw new Error(game.errors.join('\n'));
  await mkdir(path.dirname(args.out), { recursive: true });
  await writeFile(args.out, Buffer.from(url.split(',')[1], 'base64'));
  console.log(args.out);
} finally {
  await game.close();
}
