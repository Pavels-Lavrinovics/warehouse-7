// Old notices and posters: drawn into a texture atlas, then glued onto the walls by the level shader.
// The crates carry shipping labels from the same atlas.
// Every group of sheets is used once; if the same sheet hangs in two places, it is worn differently.
import { OFFICE, DIVIDER, ROOM } from '../level.js';
import { decalTexture, onWall } from './decals.js';

const S = 2048,
  N = 4, // N x N square places in the atlas
  C = S / N;
let seed = 1987;
const R = (a = 0, b = 1) => a + (b - a) * ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

const INK = '#23211f',
  FADED = '#5d5850',
  RED = '#7c2a22',
  BLUE = '#2f4460';
const SANS = 'Arial, Helvetica, sans-serif',
  SERIF = '"Times New Roman", Times, serif',
  TYPE = '"Courier New", Courier, monospace',
  HEAVY = 'Impact, "Arial Black", sans-serif';

// one line of text squeezed into the width of the sheet; sizes are shares of the sheet's width
function line(g, w, text, y, size, font = SANS, color = INK, weight = 'bold', x = 0.5, align = 'center') {
  g.font = `${weight} ${size * w}px ${font}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(text, x * w, y * w, w * 0.88);
}
const rows = (g, w, list, y, step, size, font, color, weight) =>
  list.forEach((t, i) => line(g, w, t, y + i * step, size, font, color, weight));
const bar = (g, w, x, y, a, b, color = INK) => {
  g.fillStyle = color;
  g.fillRect(x * w, y * w, a * w, b * w);
};

// strips with a phone number at the bottom, some are torn off already
function strips(g, w, h, phone, n = 8) {
  const top = h - 0.27 * w,
    s = w / n;
  g.strokeStyle = 'rgba(40,38,34,.55)';
  g.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(i * s, top);
    g.lineTo(i * s, h);
    g.stroke();
    g.save();
    g.translate((i + 0.5) * s, top + 0.135 * w);
    g.rotate(-Math.PI / 2);
    line(g, w, phone, 0, 0.06, SANS, INK, 'normal', 0);
    g.restore();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < n; i++)
    if (R() < 0.5) {
      const d = R(0, 0.05) * w;
      g.beginPath();
      g.moveTo(i * s, top + d);
      g.lineTo((i + 0.5) * s, top + d + R(-3, 6));
      g.lineTo((i + 1) * s, top + R(0, 0.05) * w);
      g.lineTo((i + 1) * s, h + 2);
      g.lineTo(i * s, h + 2);
      g.fill();
    }
  g.globalCompositeOperation = 'source-over';
}

function cat(g, w, x, y, s) {
  g.save();
  g.translate(x * w, y * w);
  g.scale(s * w, s * w);
  g.fillStyle = '#8a8274';
  g.fillRect(-1, -0.72, 2, 1.44);
  g.fillStyle = '#3b342d';
  g.fill(new Path2D('M-.75 .72C-.7 .2 -.5 .1 -.42 0L-.5 -.52L-.22 -.34H.1L.36 -.54L.34 0C.5 .15 .62 .4 .64 .72Z'));
  g.fillStyle = '#b5ab93';
  g.fillRect(-0.28, -0.16, 0.1, 0.06);
  g.fillRect(0.08, -0.16, 0.1, 0.06);
  g.restore();
}
function hook(g, w) {
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = 0.03 * w;
  g.lineCap = 'round';
  g.stroke(
    new Path2D(
      `M${0.5 * w} ${0.08 * w}V${0.28 * w}M${0.5 * w} ${0.28 * w}L${0.28 * w} ${0.5 * w}M${0.5 * w} ${0.28 * w}L${0.72 * w} ${0.5 * w}`,
    ),
  );
  bar(g, w, 0.22, 0.5, 0.56, 0.24, '#6d5238');
  for (const x of [0.22, 0.4, 0.58, 0.74]) bar(g, w, x, 0.5, 0.04, 0.24, '#4d3927');
  // someone below the load
  g.beginPath();
  g.arc(0.5 * w, 0.88 * w, 0.055 * w, 0, 7);
  g.fillStyle = INK;
  g.fill();
  g.fill(
    new Path2D(`M${0.41 * w} ${1.16 * w}V${0.99 * w}Q${0.5 * w} ${0.91 * w} ${0.59 * w} ${0.99 * w}V${1.16 * w}Z`),
  );
}
function noSmoking(g, w) {
  const x = 0.5 * w,
    y = 0.52 * w;
  g.save();
  g.translate(x, y);
  bar(g, w, -0.24, -0.035, 0.36, 0.07, FADED);
  bar(g, w, 0.13, -0.035, 0.09, 0.07, '#8c5a35');
  g.strokeStyle = RED;
  g.lineWidth = 0.065 * w;
  g.beginPath();
  g.arc(0, 0, 0.34 * w, 0, 7);
  g.moveTo(-0.24 * w, -0.24 * w);
  g.lineTo(0.24 * w, 0.24 * w);
  g.stroke();
  g.restore();
}

// What is printed; papers of the warehouse itself are in Latvian, private ones in Russian: [height / width, paper colour, drawing]
const SHEETS = {
  garage: [1.4, '#b7b09c', (g, w, h) => {
    line(g, w, 'ПРОДАМ', 0.15, 0.2);
    line(g, w, 'ГАРАЖ', 0.35, 0.24);
    rows(g, w, ['6 х 4, яма, свет,', 'ворота новые', 'СРОЧНО! недорого'], 0.58, 0.12, 0.09, SANS, INK, 'normal');
    strips(g, w, h, '5-17-32');
  }],
  cat: [1.4, '#bcb6a6', (g, w, h) => {
    line(g, w, 'ПРОПАЛА КОШКА', 0.12, 0.13, SERIF);
    cat(g, w, 0.5, 0.45, 0.33);
    rows(g, w, ['серая, уши рваные,', 'откликается на Мусю', 'ВЕРНИТЕ ПОЖАЛУЙСТА'], 0.8, 0.1, 0.075, SERIF, INK, 'normal');
    strips(g, w, h, '3-08-44', 7);
  }],
  room: [1.4, '#a9a48f', (g, w, h) => {
    line(g, w, 'СНИМУ', 0.17, 0.2, TYPE);
    rows(g, w, ['комнату или угол', 'на длительный срок.', 'Тихий, не пью,', 'порядок гарантирую'], 0.42, 0.13, 0.08, TYPE, INK, 'bold');
    strips(g, w, h, '6-21-09', 9);
  }],
  work: [1.4, '#b9ad7c', (g, w, h) => {
    bar(g, w, 0, 0, 1, 0.34);
    line(g, w, 'РАБОТА', 0.18, 0.24, HEAVY, '#b9ad7c', 'normal');
    rows(g, w, ['ГРУЗЧИКИ', 'СТОРОЖ', 'РАЗНОРАБОЧИЕ'], 0.5, 0.15, 0.13);
    line(g, w, 'оплата каждый день', 0.97, 0.085, SANS, RED);
    strips(g, w, h, '2-14-70');
  }],
  metal: [0.72, '#a8aa9c', (g, w) => {
    line(g, w, 'КУПЛЮ', 0.14, 0.2, HEAVY, RED, 'normal');
    rows(g, w, ['МЕДЬ АЛЮМИНИЙ', 'АККУМУЛЯТОРЫ', 'вывезу сам, расчёт сразу'], 0.33, 0.13, 0.1);
  }],
  fridge: [0.72, '#b4b0a4', (g, w) => {
    line(g, w, 'РЕМОНТ', 0.14, 0.16, SANS, BLUE);
    line(g, w, 'ХОЛОДИЛЬНИКОВ', 0.3, 0.12, SANS, BLUE);
    rows(g, w, ['на дому, с гарантией', 'выезд в день звонка'], 0.46, 0.12, 0.08, SANS, INK, 'normal');
  }],
  water: [1.4, '#b8b4a8', (g, w) => {
    line(g, w, 'PAZIŅOJUMS', 0.16, 0.14, TYPE);
    rows(g, w, ['14. martā no 9 līdz 17', 'siltumtrases remonta', 'dēļ nebūs karstā', 'un aukstā ūdens.', '', 'Lūdzam sagādāt', 'ūdeni iepriekš.'], 0.36, 0.1, 0.07, TYPE, INK, 'bold');
    line(g, w, 'Administrācija', 1.25, 0.07, TYPE, INK, 'bold', 0.94, 'right');
  }],
  order: [1.4, '#b1ac9c', (g, w) => {
    line(g, w, 'RĪKOJUMS Nr. 47', 0.14, 0.12, SERIF);
    line(g, w, 'noliktava Nr. 7', 0.26, 0.075, SERIF, INK, 'normal');
    for (let i = 0; i < 11; i++) bar(g, w, 0.09, 0.4 + i * 0.066, i % 4 === 3 ? 0.4 : R(0.74, 0.82), 0.016, FADED);
    line(g, w, 'Noliktavas vadītājs', 1.22, 0.06, SERIF, INK, 'normal', 0.09, 'left');
    g.strokeStyle = BLUE;
    g.lineWidth = 1.5;
    g.stroke(new Path2D(`M${0.62 * w} ${1.24 * w}q${0.05 * w} ${-0.14 * w} ${0.07 * w} 0t${0.07 * w} ${-0.03 * w}t${0.13 * w} ${-0.02 * w}`));
    g.globalAlpha = 0.5;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0.68 * w, 1.2 * w, 0.13 * w, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  }],
  shifts: [0.72, '#b6b3a6', (g, w) => {
    line(g, w, 'MAIŅU GRAFIKS', 0.08, 0.075, SANS);
    for (let i = 0; i < 9; i++) bar(g, w, 0.05, 0.16 + i * 0.06, 0.9, 0.004);
    for (let i = 0; i < 14; i++) bar(g, w, i ? 0.24 + i * 0.05 : 0.05, 0.16, 0.004, 0.48);
    for (let i = 0; i < 8; i++) {
      bar(g, w, 0.07, 0.185 + i * 0.06, R(0.1, 0.19), 0.014, FADED);
      for (let k = 1; k < 14; k++) if (R() < 0.4) bar(g, w, 0.245 + k * 0.05, 0.167 + i * 0.06, 0.04, 0.05, R() < 0.8 ? '#8d8a80' : RED);
    }
  }],
  smoke: [1.4, '#bdb8aa', (g, w) => {
    noSmoking(g, w);
    line(g, w, 'NESMĒĶĒT', 1.05, 0.18, HEAVY, RED, 'normal');
    line(g, w, 'naudas sods', 1.24, 0.09);
  }],
  load: [1.4, '#b8a988', (g, w) => {
    hook(g, w);
    bar(g, w, 0, 1.2, 1, 0.2, RED);
    line(g, w, 'NESTĀVĒT ZEM KRAVAS!', 1.3, 0.1, SANS, '#c6bda6');
  }],
  disco: [1.4, '#6b5a72', (g, w) => {
    line(g, w, 'ДИСКОТЕКА', 0.2, 0.2, HEAVY, '#c9bd9a', 'normal');
    line(g, w, '90-х', 0.56, 0.46, HEAVY, '#b98a4a', 'normal');
    rows(g, w, ['КАЖДУЮ СУББОТУ', 'ДК «СТРОИТЕЛЬ»', '21:00'], 0.92, 0.14, 0.105, SANS, '#c9bd9a');
  }],
  sale: [1.4, '#b89f3f', (g, w) => {
    line(g, w, 'РАСПРОДАЖА', 0.17, 0.2, HEAVY, RED, 'normal');
    rows(g, w, ['ОБУВЬ', 'КУРТКИ', 'ШАПКИ'], 0.42, 0.18, 0.17, HEAVY, INK, 'normal');
    bar(g, w, 0, 0.94, 1, 0.24, RED);
    line(g, w, 'ТОЛЬКО 3 ДНЯ', 1.06, 0.13, SANS, '#c9bd9a');
    line(g, w, 'рынок, павильон 12', 1.28, 0.08);
  }],
  circus: [1.4, '#3f5f66', (g, w) => {
    g.fillStyle = '#6f8584';
    for (let i = 0; i < 12; i += 2) {
      g.beginPath();
      g.moveTo(0.5 * w, 0.75 * w);
      for (const a of [i, i + 1]) g.lineTo((0.5 + 1.2 * Math.cos((a * Math.PI) / 6)) * w, (0.75 + 1.2 * Math.sin((a * Math.PI) / 6)) * w);
      g.fill();
    }
    line(g, w, 'ЦИРК', 0.3, 0.42, HEAVY, '#b9462f', 'normal');
    line(g, w, 'ШАПИТО', 0.62, 0.2, HEAVY, '#cbbf9c', 'normal');
    rows(g, w, ['тигры, воздушные гимнасты', 'и клоуны', 'с 5 по 20 июня'], 0.86, 0.13, 0.085, SANS, '#cbbf9c');
  }],
}; // prettier-ignore

// A shipping label on a crate. Two made-up carriers with forms of their own; every label has its own numbers.
const field = (g, w, name, text, x, y, size = 0.05) => {
  line(g, w, name, y, 0.026, SANS, FADED, 'normal', x, 'left');
  line(g, w, text, y + 0.022 + size * 0.55, size, SANS, INK, 'bold', x, 'left');
};
function barcode(g, w, x, y, width, height) {
  for (let t = 0; t < width;) {
    const b = [0.004, 0.004, 0.008, 0.012][(R() * 4) | 0];
    if (t + b < width) bar(g, w, x + t, y, b, height);
    t += b + [0.004, 0.006, 0.01][(R() * 3) | 0];
  }
}
const label = ({ form, no, to, town, kg, part, date }) => [
  0.6,
  form ? '#d6d1bf' : '#dcdad2',
  (g, w) => {
    if (form) {
      // an orange band on the left, the code at the bottom
      bar(g, w, 0, 0, 0.13, 0.6, '#a8602a');
      g.save();
      g.translate(0.065 * w, 0.3 * w);
      g.rotate(-Math.PI / 2);
      line(g, w, 'DZELZKRAVA', 0, 0.075, HEAVY, '#d3ccb8', 'normal', 0);
      g.restore();
      field(g, w, 'SAŅĒMĒJS', to, 0.17, 0.045, 0.062);
      line(g, w, town, 0.155, 0.038, SANS, INK, 'normal', 0.17, 'left');
      bar(g, w, 0.17, 0.195, 0.79, 0.004);
      field(g, w, 'BRUTO', `${kg} kg`, 0.17, 0.225, 0.07);
      field(g, w, 'VIETA', part, 0.5, 0.225, 0.07);
      field(g, w, 'DATUMS', date, 0.74, 0.225, 0.045);
      barcode(g, w, 0.17, 0.345, 0.79, 0.16);
      line(g, w, no, 0.545, 0.042, TYPE, INK, 'bold', 0.565);
      return;
    }
    // a ruled form with the code on the right
    line(g, w, 'ZIEMEĻU TRANSPORTS', 0.055, 0.055, SANS, BLUE, 'bold', 0.04, 'left');
    bar(g, w, 0, 0.1, 1, 0.006);
    field(g, w, 'NOSŪTĪTĀJS', 'Noliktava 7', 0.04, 0.125, 0.045);
    bar(g, w, 0, 0.205, 0.62, 0.004);
    field(g, w, 'SAŅĒMĒJS', to, 0.04, 0.23, 0.062);
    line(g, w, town, 0.342, 0.038, SANS, INK, 'normal', 0.04, 'left');
    bar(g, w, 0, 0.385, 1, 0.004);
    field(g, w, 'BRUTO', `${kg} kg`, 0.04, 0.41, 0.085);
    field(g, w, 'VIETA', part, 0.4, 0.41, 0.085);
    field(g, w, 'DATUMS', date, 0.66, 0.41, 0.05);
    line(g, w, no, 0.545, 0.036, TYPE, INK, 'bold', 0.66, 'left');
    bar(g, w, 0.62, 0.1, 0.004, 0.285);
    barcode(g, w, 0.66, 0.135, 0.3, 0.215);
  },
];

// a closed shape around the sheet: torn = how much of every side is missing, as [side, from, to, depth]
function edge(w, h, torn, grow) {
  const p = new Path2D(),
    sides = [
      [0, 0, 1, 0, w],
      [w, 0, 0, 1, h],
      [w, h, -1, 0, w],
      [0, h, 0, -1, h],
    ];
  sides.forEach(([x, y, dx, dy, len], side) => {
    for (let t = 0; t < len; t += 5) {
      let d = 0;
      for (const [q, from, to, depth, id] of torn)
        if (q === side && t > from * len && t < to * len) {
          const u = (t / len - from) / (to - from),
            n = Math.sin(t * 0.13 + id) + 0.6 * Math.sin(t * 0.31 + id * 2.3) + 0.5 * Math.sin(t * 0.83 + id * 5.1);
          d = Math.max(d, w * (depth + 0.016 * n) * Math.min(1, 5 * u * (1 - u)) - grow);
        }
      const a = x + dx * t - dy * d,
        b = y + dy * t + dx * d;
      if (side + t) p.lineTo(a, b);
      else p.moveTo(a, b);
    }
  });
  p.closePath();
  return p;
}

// one old sheet: print, stains, folds, torn edges with white fibres, a shadow on the wall
function sheet(g, [ratio, color, print], cx, cy, w, turn, wear, stains = 16, tears = 2 + wear * 5) {
  const h = w * ratio,
    c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  const p = c.getContext('2d');
  p.fillStyle = color;
  p.fillRect(0, 0, w, h);
  p.globalAlpha = 0.88;
  print(p, w, h);
  p.globalAlpha = 1;
  p.globalCompositeOperation = 'source-atop';
  // yellow and dirty spots, water marks
  for (let i = 0; i < stains; i++) {
    const x = R(0, w),
      y = R(0, h),
      r = R(0.1, 0.55) * w,
      s = p.createRadialGradient(x, y, 0, x, y, r),
      a = R(0.05, 0.24);
    s.addColorStop(0, i % 4 ? `rgba(92,74,44,${a})` : `rgba(214,208,190,${a})`);
    s.addColorStop(0.8, i % 4 ? `rgba(80,62,36,${a * 1.1})` : `rgba(214,208,190,${a * 0.6})`);
    s.addColorStop(1, 'rgba(80,62,36,0)');
    p.fillStyle = s;
    p.fillRect(0, 0, w, h);
  }
  // folds and creases: a light line with a dark one beside it
  const crease = (x0, y0, x1, y1, a) => {
    for (const [d, col] of [
      [0, `rgba(225,220,205,${a})`],
      [1.4, `rgba(30,26,20,${a * 0.8})`],
    ]) {
      // prettier-ignore
      p.strokeStyle = col;
      p.lineWidth = 1.3;
      p.beginPath();
      p.moveTo(x0 + d, y0 + d);
      p.quadraticCurveTo((x0 + x1) / 2 + R(-6, 6), (y0 + y1) / 2 + R(-6, 6), x1 + d, y1 + d);
      p.stroke();
    }
  };
  if (R() < 0.7) crease(0, h * R(0.45, 0.55), w, h * R(0.45, 0.55), 0.35);
  for (let i = 0; i < 7; i++) crease(R(0, w), R(0, h), R(0, w), R(0, h), R(0.08, 0.28));

  const torn = [];
  for (let i = 0; i < tears; i++) {
    const from = R(-0.25, 0.85);
    torn.push([(R() * 4) | 0, from, from + R(0.15, 0.3 + wear * 0.7), R(0.03, 0.08 + wear * 0.55), R(0, 90)]);
  }
  // what is left of the sheet, and the layer without print that shows along the tears
  const cut = (grow, from) => {
    const o = document.createElement('canvas');
    o.width = c.width;
    o.height = c.height;
    const q = o.getContext('2d');
    q.fillStyle = from || '#c4bfb0';
    q.fill(edge(w, h, torn, grow));
    if (!from) {
      // the strips at the bottom are holes in both layers
      q.globalCompositeOperation = 'destination-in';
      q.drawImage(c, 0, 0);
      q.globalCompositeOperation = 'source-in';
      q.fillStyle = '#bcb7a8';
      q.fillRect(0, 0, w, h);
    }
    return o;
  };
  const back = cut(0.014 * w),
    front = cut(0, '#000');
  p.globalCompositeOperation = 'destination-in';
  p.drawImage(front, 0, 0);
  g.save();
  g.translate(cx, cy);
  g.rotate(turn);
  g.shadowColor = 'rgba(0,0,0,.6)';
  g.shadowBlur = 6;
  g.shadowOffsetX = 1.5;
  g.shadowOffsetY = 3;
  g.drawImage(back, -w / 2, -h / 2);
  g.shadowColor = 'transparent';
  g.drawImage(c, -w / 2, -h / 2);
  g.restore();
}

// Places in the atlas: sheets as [name, centre x, y, width, turn, wear], sizes are shares of the place.
// Then where it hangs: see onWall(). A sheet of office paper is 0.21 m wide, a poster is 0.42 m.
const W = DIVIDER.x - DIVIDER.hw,
  E = DIVIDER.x + DIVIDER.hw;
const PAPERS = [
  [[['order', 0.26, 0.4, 0.34, -0.03, 0.15], ['garage', 0.68, 0.56, 0.34, 0.06, 0.2]], [2, -1, ROOM.z, -11.38, 1.72, 0.62]],
  [[['load', 0.5, 0.5, 0.64, 0.02, 0.12]], [0, -1, -15.275, 5, 1.75, 0.55]],
  [[['cat', 0.5, 0.5, 0.6, -0.05, 0.15]], [2, 1, 5.275, -8.02, 1.6, 0.36]],
  [[['disco', 0.5, 0.5, 0.66, -0.03, 0.75]], [0, -1, W, 8.62, 1.7, 0.66]],
  [[['smoke', 0.5, 0.5, 0.62, 0.03, 0.2]], [0, -1, OFFICE.x, -5.75, 1.75, 0.5]],
  [[['water', 0.28, 0.5, 0.38, 0.04, 0.3], ['fridge', 0.72, 0.34, 0.4, -0.06, 0.2], ['metal', 0.7, 0.68, 0.42, 0.05, 0.3]], [0, 1, E, -1.4, 1.65, 0.62]],
  [[['sale', 0.5, 0.5, 0.64, 0.05, 0.9]], [2, -1, ROOM.z, 4.6, 1.7, 0.66]],
  [[['work', 0.5, 0.5, 0.6, 0.04, 0.25]], [0, -1, 7.225, 5.02, 1.62, 0.38]],
  [[['circus', 0.5, 0.5, 0.66, -0.02, 0.6]], [2, 1, -4.725, 0, 1.72, 0.54]],
  [[['room', 0.5, 0.5, 0.6, -0.08, 0.35]], [2, -1, 9.225, 14.02, 1.58, 0.36]],
  [[['shifts', 0.5, 0.3, 0.72, 0.01, 0.1], ['order', 0.34, 0.72, 0.28, -0.05, 0.6]], [2, 1, OFFICE.z, 13.85, 1.6, 0.62]],
  [[['garage', 0.5, 0.5, 0.58, 0.09, 1]], [0, 1, -ROOM.x, 6.95, 1.68, 0.38]],
]; // prettier-ignore

// Labels take the last row of the atlas, two in every place: [what is written, turn, number of torn places, where it is stuck]
const LABELS = [
  [{ form: 0, no: 'ZT 40718-26', to: 'SIA Vējupe', town: 'Dokmuiža, Ostas iela 12', kg: 118, part: '1/2', date: '14.03.' }, -0.03, 0, [0, -1, 2.8, 9.74, 0.76, 0.46]],
  [{ form: 1, no: '5 903 117 264', to: 'Darbnīca Nr. 3', town: 'Upesgals, 4. vārti', kg: 86, part: '3/4', date: '02.04.' }, 0.05, 1, [2, -1, 8.9, 4.5, 0.6, 0.5]],
  [{ form: 1, no: '5 903 098 551', to: 'SIA Rīts un Ko', town: 'Priedkalni, Stacijas iela 5', kg: 64, part: '1/1', date: '27.03.' }, -0.06, 0, [0, -1, -10.1, 10.38, 1.78, 0.46]],
  [{ form: 0, no: 'ZT 39902-11', to: 'Kuģu remonts', town: 'Dokmuiža, 2. piestātne', kg: 131, part: '2/5', date: '08.02.' }, 0.02, 1, [0, 1, -15.8, 1.33, 0.8, 0.46]],
  [{ form: 0, no: 'ZT 41155-03', to: 'SIA Liepzars', town: 'Upesgals, Dzirnavu iela 30', kg: 97, part: '4/4', date: '21.03.' }, 0.07, 0, [2, 1, -8.9, -4.92, 0.66, 0.46]],
  [{ form: 1, no: '5 903 121 840', to: 'Noliktava 12', town: 'Upesgals, 1. rampa', kg: 142, part: '2/2', date: '11.04.' }, -0.02, 1, [0, -1, 8, 1.2, 0.86, 0.5]],
  [{ form: 0, no: 'ZT 40733-18', to: 'Elektrocehs', town: 'Priedkalni, Rūpnīcas iela 1', kg: 73, part: '1/3', date: '16.03.' }, -0.08, 0, [2, 1, 2.8, 8.735, 0.46, 0.4]],
]; // prettier-ignore
// the label of an oil barrel, in the last free place
const OIL = [0.6, '#cfc9b4', (g, w) => {
  bar(g, w, 0, 0, 1, 0.15, '#7c2a22');
  line(g, w, 'MOTOREĻĻA', 0.08, 0.11, HEAVY, '#d8d2be', 'normal');
  line(g, w, 'M-8V', 0.27, 0.17, HEAVY, INK, 'normal', 0.05, 'left');
  field(g, w, 'NETO', '180 kg', 0.05, 0.4, 0.07);
  field(g, w, 'PARTIJA', '0417', 0.36, 0.4, 0.07);
  line(g, w, 'SARGĀT NO UGUNS', 0.555, 0.04, SANS, RED, 'bold', 0.05, 'left');
  // a flame in a diamond
  g.strokeStyle = g.fillStyle = INK;
  g.lineWidth = 0.012 * w;
  g.stroke(new Path2D(`M${0.79 * w} ${0.19 * w}l${0.17 * w} ${0.17 * w}l${-0.17 * w} ${0.17 * w}l${-0.17 * w} ${-0.17 * w}z`));
  g.save();
  g.translate(0.79 * w, 0.36 * w);
  g.scale(w * 0.085, w * 0.085);
  g.fill(new Path2D('M-.1 -1.1C.5 -.6 .2 -.3 .5 -.05C.6 -.2 .6 -.3 .58 -.45C1 .1 .8 .85 0 .85C-.8 .85 -.9 .2 -.5 -.25C-.4 0 -.3 .05 -.2 .05C-.35 -.4 0 -.7 -.1 -1.1Z'));
  g.restore();
}]; // prettier-ignore
const slot = (i) => [(i >> 1) * C, S - C + ((i % 2) * C) / 2]; // left and top corner, C wide and C / 2 high

// left, bottom, width and height of the oil label in the texture
export const OIL_LABEL = [slot(LABELS.length)[0] / S, 1 - (slot(LABELS.length)[1] + C / 2) / S, C / S, C / 2 / S];

export function paperTexture() {
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  PAPERS.forEach(([sheets], i) => {
    const x = (i % N) * C,
      y = ((i / N) | 0) * C;
    for (const [name, cx, cy, w, turn, wear] of sheets)
      sheet(g, SHEETS[name], x + cx * C, y + cy * C, w * C, turn, wear);
  });
  LABELS.forEach(([text, turn, torn], i) => {
    const [x, y] = slot(i);
    sheet(g, label(text), x + C / 2, y + C / 4, C * 0.72, turn, 0, 5, torn);
  });
  const [ox, oy] = slot(LABELS.length);
  sheet(g, OIL, ox + C / 2, oy + C / 4, C * 0.72, 0.03, 0, 6, 2);
  return decalTexture(c);
}

export const paperQuads = () =>
  [
    ...PAPERS.map(([, place], i) => onWall(place, 1, [(i % N) / N, 1 - (((i / N) | 0) + 1) / N, 1 / N, 1 / N])),
    ...LABELS.map(([, , , place], i) => {
      const [x, y] = slot(i);
      return onWall(place, 0.5, [x / S, 1 - (y + C / 2) / S, C / S, C / 2 / S]);
    }),
  ].filter(Boolean);
