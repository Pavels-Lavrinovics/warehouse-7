// Graffiti: drawn once into a texture atlas, then painted onto the walls by the level shader.
// Every drawing is used in one place only, so nothing on the map repeats.
import { DIVIDER, ROOM } from '../level.js';
import { decalTexture, onWall } from './decals.js';
import { DRAWINGS } from './drawings.js';

const S = 2048; // atlas size: big drawings 1024 x 512 in the upper half, tags 512 x 256 in the lower half

// Where the drawings hang: see onWall(). A drawing is half as high as it is wide.
const W = DIVIDER.x - DIVIDER.hw,
  E = DIVIDER.x + DIVIDER.hw;
const BIG = [['igor', [0, 1, E, 2, 1.45, 4.2]]]; // up to 4
const TAGS = [
  ['style', [2, -1, ROOM.z, -14.9, 1.7, 2.7]],
  ['short', [0, -1, W, -0.9, 1.7, 2.4]],
  ['reader', [2, -1, ROOM.z, -9.6, 1.6, 2.8]],
  ['zone', [0, 1, -ROOM.x, 9.6, 1.6, 2.9]],
  ['cops', [0, 1, -ROOM.x, -8, 1.65, 3]],
  ['prime', [0, -1, W, 11.2, 1.6, 2.4]],
  ['good', [2, -1, ROOM.z, 8.6, 1.65, 2.8]],
  ['green', [0, -1, ROOM.x, 11, 1.55, 2.8]],
  ['nike', [2, 1, -ROOM.z, 8, 1.6, 2.9]],
]; // up to 16

// name, place on the wall, and the rectangle in the atlas in pixels
const ALL = [
  ...BIG.map(([name, at], i) => ({ name, at, x: (i % 2) * 1024, y: (i >> 1) * 512, w: 1024, h: 512 })),
  ...TAGS.map(([name, at], i) => ({ name, at, x: (i % 4) * 512, y: 1024 + (i >> 2) * 256, w: 512, h: 256 })),
];

export function graffitiTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  for (const { name, x, y, w, h } of ALL) {
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.rect(4, 4, w - 8, h - 8);
    g.clip();
    for (const [color, line, d] of DRAWINGS[name]) {
      const path = new Path2D(d);
      g.strokeStyle = g.fillStyle = g.shadowColor = color;
      g.shadowBlur = line * 0.8; // soft edge of a spray can
      g.lineWidth = line;
      if (line) g.stroke(path);
      else g.fill(path);
    }
    g.restore();
  }
  return decalTexture(c);
}

export const graffitiQuads = () =>
  ALL.map(({ at, x, y, w, h }) => onWall(at, 0.5, [x / S, 1 - (y + h) / S, w / S, h / S]));
