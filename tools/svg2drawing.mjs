// Turns an SVG exported from Figma into an entry of DRAWINGS in js/render/drawings.js.
//   node tools/svg2drawing.mjs name file.svg
// The frame must be 512 x 256 or 1024 x 512. Everything has to be a path: outline text in Figma first.
import { readFileSync } from 'node:fs';

const [name, file] = process.argv.slice(2);
if (!file) throw new Error('Usage: node tools/svg2drawing.mjs name file.svg');
const svg = readFileSync(file, 'utf8');
const attr = (tag, k) => tag.match(new RegExp(` ${k}="([^"]*)"`))?.[1];
const NAMED = { white: '#ffffff', black: '#000000' };

// a rect is the background or the clip of the frame, so it is skipped
const other = svg.match(/<(circle|ellipse|line|polygon|polyline|text|image)\b/);
if (other) throw new Error(`<${other[1]}> is not supported, flatten it to a path in Figma`);
const rows = (svg.match(/<path[^>]*>/g) ?? []).map((tag) => {
  const d = attr(tag, 'd').replace(/-?\d+\.?\d*(?:e-?\d+)?/g, (n) => String(Math.round(n * 10) / 10));
  const stroke = attr(tag, 'stroke');
  const color = (NAMED[stroke ?? attr(tag, 'fill')] ?? stroke ?? attr(tag, 'fill') ?? '#000000').toLowerCase();
  // the result is source code, so let nothing unexpected through
  if (!/^[MLHVCQSTAZ\d.,\s-]*$/i.test(d) || !/^#[\da-f]{6}$/.test(color)) throw new Error(`Unexpected path: ${tag}`);
  return `    ['${color}', ${stroke ? Number(attr(tag, 'stroke-width') ?? 1) : 0}, '${d}'],`;
});
if (!rows.length) throw new Error('No paths in the file');
console.log([`  ${name}: [`, ...rows, '  ],'].join('\n'));
