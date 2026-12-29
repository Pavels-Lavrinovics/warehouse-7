// Graffiti: drawn once into a texture atlas, then painted onto the walls by the level shader.
// Every drawing is used in one place only, so nothing on the map repeats.
import { DIVIDER, OFFICE, ROOM } from '../level.js';
import { decalTexture, onWall } from './decals.js';
import { DRAWINGS } from './drawings.js';

// a crooked star in a circle that does not close, sprayed in one go; the same format as in drawings.js
DRAWINGS.pentagram = [
  ['#d8201a', 7, 'M318 41C287 16 226 14 187 44C143 78 136 146 169 189C203 234 287 243 333 203C377 164 378 92 341 57C331 47 318 38 301 33'],
  ['#d8201a', 6, 'M334 62C349 80 358 104 357 131'],
  ['#d8201a', 8, 'M194 214C214 158 238 92 259 17C276 76 300 146 327 219C278 180 218 134 146 99C214 96 291 97 371 91C311 131 247 172 184 221'],
]; // prettier-ignore

// Marks on the crates in Latvian, sprayed through a stencil: lines of text in a 512 x 256 frame, ^ is an arrow
const INK = '#1a1917';
const STENCILS = {
  up: ['^ AUGŠA ^'],
  careful: ['NEAPGĀZT'],
  store: ['NOLIKTAVA 7', 'VIETA 14'],
  weight: ['BRUTO 120 KG', 'NETO 96 KG'],
};
function stencil(g, lines) {
  const size = lines.length > 1 ? 84 : 120;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = g.shadowColor = INK;
  g.shadowBlur = 3;
  g.font = `bold ${size}px "Arial Narrow", Arial, sans-serif`;
  lines.forEach((text, n) => {
    const y = 128 + (n - (lines.length - 1) / 2) * size * 1.15,
      w = Math.min(470, g.measureText(text).width);
    if (text.includes('^')) {
      for (const x of [70, 442]) g.fill(new Path2D(`M${x} 66l34 44h-22v80h-24v-80h-22z`));
      g.fillText(text.replace(/[ ^]/g, ''), 256, y, 290);
    } else g.fillText(text, 256, y, 470);
    // thin bridges that hold the stencil together
    g.globalCompositeOperation = 'destination-out';
    g.shadowBlur = 0;
    const from = text.includes('^') ? 120 : 256 - w / 2,
      step = (512 - 2 * from) / text.replace(/[ ^]/g, '').length;
    for (let x = from + step / 2; x < 512 - from; x += step) g.fillRect(x - 2.5, y - size / 2, 5, size);
    g.globalCompositeOperation = 'source-over';
    g.shadowBlur = 3;
  });
}

const S = 2048; // atlas size

// Groups of drawings. People write next to each other and over each other, so most of them share a few spots
// and long walls stay empty. Lengths are in metres.
//   at: see onWall(); its last number is the width of the group, the height is half of it
//   atlas: x, y and width in the atlas, in pixels
//   items: [name, right and up from the middle, width of its Figma frame, turn]; later ones cover earlier ones
const W = DIVIDER.x - DIVIDER.hw,
  E = DIVIDER.x + DIVIDER.hw;
const GROUPS = [
  {
    at: [0, -1, W, 2.5, 1.45, 4.8],
    atlas: [0, 0, 1024],
    items: [
      ['zone', -0.25, -0.12, 3.7, -0.04],
      ['short', -1.75, -0.5, 2.1, -0.14],
      ['green', 1.05, -0.38, 2.7, 0.1],
    ],
  },
  {
    at: [2, -1, ROOM.z, -14.7, 1.45, 3.4],
    atlas: [1024, 768, 1024],
    items: [
      ['prime', -0.3, 0.22, 2.7, 0.04],
      ['nike', 0.5, -0.3, 2.3, -0.1],
    ],
  },
  { at: [0, 1, E, 2, 1.45, 4.2], atlas: [0, 768, 1024], items: [['igor', 0, 0, 4.2, 0]] },
  { at: [2, 1, -ROOM.z, 8.3, 1.5, 3.2], atlas: [0, 1280, 768], items: [['cops', 0, 0, 3, 0.05]] },
  { at: [0, -1, ROOM.x, 12.1, 1.3, 2.4], atlas: [768, 1280, 768], items: [['good', 0, 0, 2.1, -0.06]] },
  { at: [2, 1, -9.98, -12.3, 1.45, 3.4], atlas: [0, 1664, 768], items: [['style', 0, 0, 3.3, 0.05]] }, // container
  { at: [0, -1, OFFICE.x, -8.3, 1.75, 3.2], atlas: [768, 1664, 768], items: [['reader', 0, 0, 2.9, -0.05]] },
  // crates
  { at: [0, -1, 3.5, 9.6, 1.72, 0.84], atlas: [1024, 512, 512], items: [['up', 0, 0, 0.72, 0]] },
  { at: [0, -1, -10.1, 10.5, 1.66, 0.84], atlas: [1536, 512, 512], items: [['careful', 0, 0, 0.8, 0.02]] },
  { at: [2, -1, 8.9, 4.7, 0.66, 0.98], atlas: [0, 512, 512], items: [['store', 0, 0, 0.9, -0.03]] },
  { at: [0, 1, -15.8, 1.6, 0.6, 0.98], atlas: [512, 512, 512], items: [['weight', 0, 0, 0.9, 0.02]] },
  { at: [1, 1, 0, 12.6, -10.2, 4.8], atlas: [1024, 0, 1024], items: [['pentagram', 0, 0, 4.7, 0.16]] }, // office floor
];

export function graffitiTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.lineCap = g.lineJoin = 'round';
  for (const { at, atlas, items } of GROUPS) {
    const [x, y, w] = atlas,
      metre = w / at[5];
    g.save();
    g.beginPath();
    g.rect(x + 4, y + 4, w - 8, w / 2 - 8);
    g.clip();
    for (const [name, right, up, width, turn] of items) {
      const frame = name === 'igor' ? 1024 : 512,
        k = (width * metre) / frame;
      g.setTransform(k, 0, 0, k, x + w / 2 + right * metre, y + w / 4 - up * metre);
      g.rotate(turn);
      g.translate(-frame / 2, -frame / 4);
      if (STENCILS[name]) stencil(g, STENCILS[name]);
      for (const [color, line, d] of DRAWINGS[name] || []) {
        const path = new Path2D(d);
        g.strokeStyle = g.fillStyle = g.shadowColor = color;
        g.shadowBlur = line * 0.8 * k; // soft edge of a spray can
        g.lineWidth = line;
        if (line) g.stroke(path);
        else g.fill(path);
      }
    }
    g.restore();
  }
  return decalTexture(c);
}

export const graffitiQuads = () =>
  GROUPS.map(({ at, atlas: [x, y, w] }) => onWall(at, 0.5, [x / S, 1 - (y + w / 2) / S, w / S, w / 2 / S]));
