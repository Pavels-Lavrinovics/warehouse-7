// What hangs on the walls: the steel door, two electrical cabinets and the pipes.
// The door and the cabinets are plain boxes in level.js (collision, baked light), this is what is seen.
import * as THREE from 'three';
import { DOORWAY, ROOM, shown } from '../level.js';
import { U } from './uniforms.js';
import { VS_DYN, FS_DYN } from './shaders.js';
import { shadowMat } from './materials.js';
import { decalTexture } from './decals.js';

// materials, see fitting() in shaders.js
const DOOR = 0,
  CABINET = 1,
  PIPE = 3,
  VOID = 4,
  SIGN = 5;
export const STEEL = 2,
  MORTAR = 6,
  WOOD_UP = 7, // the grain runs up
  WOOD_ACROSS = 8;

const Z = ROOM.z, // everything here is on the south wall, except for one pipe
  GREEN = '#59665c',
  GREY = '#83877f',
  ZINC = '#6e706d',
  BLACK = '#1d1c1b',
  BROWN = '#6b5a4c',
  RED = '#6f3d2e';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ---- parts ----
export class Parts {
  constructor() {
    this.a = { position: [], normal: [], aCol: [], aM: [], aKind: [], aU: [] };
    this.seed = 0;
  }
  // uv: coordinates of the surface in metres, so that paint and rust do not stretch. shade: how much light gets there
  add(g, uv, kind, color, shade = 1, matrix) {
    if (matrix) g.applyMatrix4(matrix);
    const { a } = this,
      { position: p, normal: n } = g.attributes,
      c = new THREE.Color(color),
      s = (this.seed = (this.seed + 0.618) % 1);
    for (const i of g.index ? g.index.array : Array.from({ length: p.count }, (_, k) => k)) {
      a.position.push(p.getX(i), p.getY(i), p.getZ(i));
      a.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      a.aCol.push(c.r, c.g, c.b);
      a.aM.push(shade, 0);
      a.aKind.push(kind);
      a.aU.push(uv[i * 2], uv[i * 2 + 1], s);
    }
  }
  // a box with rounded edges: centre, size, radius of the edge
  box(kind, color, [x, y, z], [w, h, d], { r = 0.004, shade, matrix } = {}) {
    const g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4),
      { position: p, normal: n } = g.attributes,
      half = [w / 2, h / 2, d / 2],
      b = Math.min(r, ...half.map((v) => v * 0.7)),
      uv = [];
    for (let i = 0; i < p.count; i++) {
      const face = [n.getX(i), n.getY(i), n.getZ(i)],
        q = [p.getX(i), p.getY(i), p.getZ(i)].map((v, k) => {
          const t = Math.round(v * 4); // -2 to 2: the edge, the start of the rounding, the middle
          return face[k] ? Math.sign(v) * half[k] : [-half[k], b - half[k], 0, half[k] - b, half[k]][t + 2];
        }),
        core = q.map((v, k) => Math.min(half[k] - b, Math.max(b - half[k], v))),
        o = V(...q.map((v, k) => v - core[k])).normalize();
      p.setXYZ(i, x + core[0] + o.x * b, y + core[1] + o.y * b, z + core[2] + o.z * b);
      n.setXYZ(i, o.x, o.y, o.z);
      const c = [x + q[0], y + q[1], z + q[2]];
      uv.push(...(face[0] ? [c[2], c[1]] : face[1] ? [c[0], c[2]] : [c[0], c[1]]));
    }
    this.add(g, uv, kind, color, shade, matrix);
  }
  // a round bar or tube from a to b
  rod(kind, color, a, b, r, { sides = 12, caps = true, shade, matrix, r2 = r } = {}) {
    const d = b.clone().sub(a),
      L = d.length(),
      g = new THREE.CylinderGeometry(r2, r, L, sides, 1, !caps),
      t = g.attributes.uv,
      uv = [];
    for (let i = 0; i < t.count; i++) {
      const side = Math.abs(g.attributes.normal.getY(i)) < 0.9;
      uv.push(...(side ? [t.getY(i) * L + a.x + a.y, t.getX(i) * 6.283 * r] : [t.getX(i) * r * 2, t.getY(i) * r * 2]));
    }
    const m = new THREE.Matrix4().compose(
      a.clone().add(b).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()),
      V(1, 1, 1),
    );
    this.add(g, uv, kind, color, shade, matrix ? matrix.clone().multiply(m) : m);
  }
  tube(kind, color, curve, r, { n = 8, sides = 10, shade, matrix } = {}) {
    const g = new THREE.TubeGeometry(curve, n, r, sides),
      t = g.attributes.uv,
      L = curve.getLength(),
      uv = [];
    for (let i = 0; i < t.count; i++) uv.push(t.getX(i) * L, t.getY(i) * 6.283 * r);
    this.add(g, uv, kind, color, shade, matrix);
  }
  // a pipe through several points with round bends
  run(kind, color, points, r, bend) {
    let from = points[0];
    for (let i = 1; i < points.length; i++) {
      const p = points[i],
        last = i === points.length - 1,
        back = from.clone().sub(p).normalize().multiplyScalar(bend).add(p);
      this.rod(kind, color, from, last ? p : back, r, { caps: last });
      if (last) break;
      const on = points[i + 1].clone().sub(p).normalize().multiplyScalar(bend).add(p),
        k = 0.552; // the bend is close to a quarter of a circle
      this.tube(kind, color, new THREE.CubicBezierCurve3(back, back.clone().lerp(p, k), on.clone().lerp(p, k), on), r);
      from = on;
    }
  }
  // a surface of nu x nv cells: f(i, j) gives the point, its place on the surface and how much light gets there
  grid(kind, color, nu, nv, f, matrix) {
    const { a } = this,
      c = new THREE.Color(color),
      s = (this.seed = (this.seed + 0.618) % 1),
      g = new THREE.BufferGeometry(),
      list = [],
      index = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) list.push(f(i, j));
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const k = i * (nv + 1) + j;
        index.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1);
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((v) => v.at), 3)); // prettier-ignore
    g.setIndex(index);
    g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const { position: p, normal: n } = g.attributes;
    for (const i of index) {
      a.position.push(p.getX(i), p.getY(i), p.getZ(i));
      a.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      a.aCol.push(c.r, c.g, c.b);
      a.aM.push(list[i].shade, 0);
      a.aKind.push(kind);
      a.aU.push(...list[i].uv, s);
    }
  }
  // sheet steel facing -z with a rounded rim, bent by warp(x, y)
  sheet(kind, color, [x0, x1, y0, y1], z, thick, warp, lit, matrix) {
    const r = 0.0025,
      cells = (from, to) => {
        const n = Math.max(1, Math.round((to - from) / 0.025));
        const inner = Array.from({ length: n + 1 }, (_, i) => from + r + ((to - from - 2 * r) * i) / n);
        return [[from, thick], [from, r], [from + r * 0.3, r * 0.3], ...inner.map((v) => [v, 0]), [to - r * 0.3, r * 0.3], [to, r], [to, thick]]; // prettier-ignore
      },
      U = cells(x0, x1),
      Y = cells(y0, y1);
    this.grid(
      kind,
      color,
      U.length - 1,
      Y.length - 1,
      (i, j) => {
        const [x, a] = U[i],
          [y, b] = Y[j];
        return { at: [x, y, z + Math.max(a, b) + warp(x, y)], uv: [x - 17.2, y + 0.55], shade: lit(x, y) };
      },
      matrix,
    );
  }
  plate(x0, x1, y0, y1, z, [u, v, w, h]) {
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0).rotateY(Math.PI).translate((x0 + x1) / 2, (y0 + y1) / 2, z),
      t = g.attributes.uv,
      uv = [];
    for (let i = 0; i < t.count; i++) uv.push(u + t.getX(i) * w, v + t.getY(i) * h);
    this.add(g, uv, SIGN, '#ffffff');
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of Object.entries({ position: 3, normal: 3, aCol: 3, aM: 2, aKind: 1, aU: 3 }))
      g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], n));
    return g;
  }
}

// ---- soft shadows and rust stains on the walls ----
class Marks {
  constructor() {
    this.a = { position: [], normal: [], uv: [], aS: [], aT: [] };
    this.index = [];
  }
  // a rectangle on the wall z = side * ROOM.z that fades out over `soft` metres around its core
  add(x, y, w, h, soft, tint, stain = 0, side = 1) {
    const { a, index } = this,
      base = a.position.length / 3,
      W = w / 2 + soft,
      H = h / 2 + soft;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      a.position.push(x + p * W, y + q * H, side * Z);
      a.normal.push(0, 0, -side);
      a.uv.push(p * W, q * H);
      a.aS.push(w / 2, h / 2, soft, stain);
      a.aT.push(...tint);
    } // prettier-ignore
    index.push(...(side > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((k) => k + base));
  }
  shadow(x, y, w, h, soft, dark, side) {
    this.add(x, y, w, h, soft, [1 - dark, 1 - dark, 1 - dark * 0.96], 0, side);
  }
  stain(x, top, w, h, side) {
    this.add(x, top - h / 2, w, h, 0.05, [0.62, 0.45, 0.33], 1, side);
  }
  mesh() {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of Object.entries({ position: 3, normal: 3, uv: 2, aS: 4, aT: 3 }))
      g.setAttribute(k, new THREE.Float32BufferAttribute(this.a[k], n));
    g.setIndex(this.index);
    const m = new THREE.Mesh(
      g,
      shadowMat(
        `uniform sampler2D tNoise; varying vec2 vU; varying vec3 vP; varying vec4 vS; varying vec3 vT;
void main(){
  vec2 d = max(abs(vU) - vS.xy, 0.) / vS.z; float k = smoothstep(1., 0., length(d)); k *= k;
  if (vS.w > .5) { // rust washed down the wall: streaks that get thinner towards the bottom
    float down = clamp(.5 - vU.y / (2. * vS.y), 0., 1.), n = texture2D(tNoise, vec2(vP.x * 1.9, vP.y * .07)).g * .65 + texture2D(tNoise, vec2(vP.x * 6.1, vP.y * .21)).g * .35;
    k *= smoothstep(.3 + .32 * down, .5 + .32 * down, n) * smoothstep(1.02, .6, down); }
  gl_FragColor = vec4(mix(vec3(1.), vT, k), 1.); }`,
        { tNoise: U.tNoise },
        `attribute vec4 aS; attribute vec3 aT; varying vec4 vS; varying vec3 vT;`,
        `vS = aS; vT = aT;`,
      ),
    );
    m.name = 'shadows of fittings';
    m.renderOrder = 0.7; // after graffiti and papers
    return m;
  }
}

// ---- signs: words on the door above, plates of the cabinets below ----
function signs() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#b9b3a2';
  g.font = 'bold 92px "Arial Narrow", Arial, sans-serif';
  g.fillText('NEAIZKRAUT', 256, 128, 480);
  // the gaps of a stencil
  g.globalCompositeOperation = 'destination-out';
  for (let x = 40; x < 500; x += 47) g.fillRect(x, 70, 5, 120);
  g.globalCompositeOperation = 'source-over';
  // a flash in a triangle
  g.translate(128, 384);
  g.fillStyle = '#1b1917';
  g.lineJoin = 'round';
  g.lineWidth = 22;
  g.beginPath();
  g.moveTo(0, -92);
  g.lineTo(106, 88);
  g.lineTo(-106, 88);
  g.closePath();
  g.strokeStyle = '#1b1917';
  g.fill();
  g.stroke();
  g.fillStyle = '#b8931f';
  g.beginPath();
  g.moveTo(0, -78);
  g.lineTo(92, 80);
  g.lineTo(-92, 80);
  g.closePath();
  g.fill();
  g.fillStyle = '#1b1917';
  g.fill(new Path2D('M10 -44L-26 26L0 20L-12 68L30 4L4 10Z'));
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#a9a595';
  g.fillRect(262, 300, 244, 168);
  g.fillStyle = '#5d1f18';
  g.font = 'bold 54px "Arial Narrow", Arial, sans-serif';
  g.fillText('SADALE 2', 384, 345, 220);
  g.fillStyle = '#26231f';
  g.font = 'bold 46px "Arial Narrow", Arial, sans-serif';
  g.fillText('380 / 220 V', 384, 415, 220);
  return decalTexture(c);
}

// ---- the door, seen from the hall: hinges on the right (-x), lock on the left ----
// It stands in an opening of the wall (DOORWAY in level.js), a few centimetres deep.
const bump = (x, y, cx, cy, r) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (r * r));
const ramp = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// kicks and pallets left dents, the lower corner at the lock was levered out; x from the middle of the leaf
const dent = (x, y) =>
  0.034 * bump(x, y, -0.12, 0.5, 0.15) +
  0.024 * bump(x, y, 0.17, 0.66, 0.1) +
  0.02 * bump(x, y, -0.3, 1.22, 0.13) +
  0.018 * bump(x, y, 0.1, 1.78, 0.2) +
  0.005 * Math.sin(x * 5 + y * 2.3) * Math.sin(y * 3.1 + 1) -
  0.045 * ramp(0.12, 0.53, x) * ramp(0.42, 0.02, y);

function door(p, m) {
  const { x, hw, h } = DOORWAY,
    face = Z + 0.035, // the frame
    front = Z + 0.05; // the leaf
  // mortar between the bricks and the frame, crumbled unevenly
  const path = [];
  for (let y = 0; y < h; y += 0.02) path.push([-1, y, 0]);
  for (let t = -1; t <= 1; t += 0.035) path.push([t, h, 1]);
  for (let y = h; y > -0.01; y -= 0.02) path.push([1, Math.max(0, y), 0]);
  p.grid(MORTAR, '#77736a', path.length - 1, 7, (i, j) => {
    const [s, y, top] = path[i],
      t = 1 - j / 7,
      n =
        Math.sin(i * 0.31) * Math.sin(i * 0.127 + 2) + 0.6 * Math.sin(i * 0.83 + j) + 0.4 * Math.sin(i * 1.9 + j * 2.1),
      hole = Math.sin(Math.PI * t) * (0.012 + 0.022 * ramp(0.1, 0.9, n)),
      z = Z + 0.001 + 0.046 * t + hole;
    const inset = 0.064 * t - 0.01; // starts behind the wall, so that no light comes through the seam
    return {
      at: [
        x + Math.max(-hw + inset, Math.min(hw - inset, s * (hw + 0.01))),
        top ? h - inset : Math.min(y, h - inset),
        z,
      ],
      uv: [x + s * hw + 0.05 * t, y + (top ? s : 0)],
      shade: 1.25 - 7 * (z - Z),
    };
  });
  p.box(VOID, BLACK, [x, h / 2, Z + 0.17], [hw * 2 + 0.1, h + 0.1, 0.01]);
  for (const s of [-1, 1]) {
    p.box(DOOR, GREEN, [x + s * 0.571, 1.11, face + 0.035], [0.062, 2.28, 0.07], { shade: 0.85, r: 0.006 });
    p.box(DOOR, GREEN, [x + s * 0.535, 1.11, face + 0.06], [0.03, 2.28, 0.05], { shade: 0.35 }); // the stop behind the leaf
  }
  p.box(DOOR, GREEN, [x, 2.221, face + 0.035], [1.09, 0.08, 0.07], { shade: 0.72, r: 0.006 });
  p.box(STEEL, ZINC, [x, 0.008, Z + 0.07], [1.1, 0.016, 0.14], { shade: 0.7 });

  // the leaf hangs a little askew: the gap at the top grows towards the lock
  const sag = new THREE.Matrix4().makeRotationZ(-0.0075).setPosition(x - 0.53, 0.03, 0),
    W = 1.05,
    H = 2.125,
    lit = (a, b) =>
      1.25 *
      (1 - 0.5 * Math.exp((b - H) / 0.07)) *
      (1 - 0.35 * Math.exp(-a / 0.03)) *
      (1 - 0.35 * Math.exp((a - W) / 0.03));
  const sheet = (x0, x1, y0, y1, out, thick) =>
    p.sheet(DOOR, GREEN, [x0, x1, y0, y1], front - out, thick, (a, b) => dent(a - W / 2, b), lit, sag);
  sheet(0, W, 0, H, 0, 0.03);
  for (const [x0, x1, y0, y1] of [
    [0.004, 0.066, 0.004, H - 0.004],
    [W - 0.066, W - 0.004, 0.004, H - 0.004],
    [0.066, W - 0.066, 0.004, 0.066],
    [0.066, W - 0.066, 0.9, 0.95],
    [0.066, W - 0.066, H - 0.066, H - 0.004],
  ])
    sheet(x0, x1, y0, y1, 0.006, 0.006);
  for (const y of [0.34, 1.9]) {
    const a = x - 0.535,
      z = face - 0.008;
    p.box(DOOR, GREEN, [a - 0.03, y, z + 0.006], [0.05, 0.13, 0.005], { r: 0.002 });
    p.rod(DOOR, GREEN, V(a, y - 0.075, z), V(a, y - 0.002, z), 0.0135);
    p.rod(DOOR, GREEN, V(a, y + 0.002, z), V(a, y + 0.075, z), 0.0135);
    p.rod(STEEL, ZINC, V(a, y + 0.075, z), V(a, y + 0.084, z), 0.008);
  }
  // handle: a bent bar on a worn plate, it does not come up all the way any more; the keyhole under it
  const hx = x + 0.487,
    hz = front - 0.006;
  p.box(STEEL, ZINC, [hx, 1.12, hz - 0.003], [0.05, 0.25, 0.006], { r: 0.002 });
  for (const y of [1.012, 1.228])
    p.rod(STEEL, ZINC, V(hx, y, hz), V(hx, y, hz - 0.008), 0.0055, { r2: 0.004, sides: 8 });
  p.run(STEEL, ZINC, [V(hx, 1.18, hz), V(hx, 1.18, hz - 0.052), V(hx - 0.125, 1.155, hz - 0.052)], 0.0085, 0.02);
  p.rod(STEEL, ZINC, V(hx, 1.18, hz), V(hx, 1.18, hz - 0.014), 0.016);
  p.box(VOID, BLACK, [hx, 1.06, hz - 0.006], [0.007, 0.024, 0.002]);
  // hasp and padlock
  const lz = face - 0.004;
  p.box(STEEL, ZINC, [x + 0.47, 1.45, lz], [0.15, 0.036, 0.005], { r: 0.002 });
  p.box(STEEL, ZINC, [x + 0.575, 1.45, lz + 0.002], [0.045, 0.06, 0.005], { r: 0.002 });
  p.box(STEEL, ZINC, [x + 0.525, 1.45, lz - 0.012], [0.006, 0.03, 0.03], { r: 0.002 });
  const arc = [V(-0.017, 0, 0), V(-0.017, 0.035, 0), V(0, 0.05, 0), V(0.017, 0.035, 0), V(0.017, 0, 0)];
  const at = new THREE.Matrix4().makeRotationZ(0.12).setPosition(x + 0.53, 1.413, lz - 0.02);
  p.tube(STEEL, '#8d8c88', new THREE.CatmullRomCurve3(arc), 0.0042, { n: 14, matrix: at });
  p.box(STEEL, '#6b5a35', [0, -0.022, 0], [0.052, 0.045, 0.022], { r: 0.005, matrix: at });
  m.stain(x - 0.66, 0.3, 0.16, 0.3);
}

// ---- cabinets ----
function closedCabinet(p, m) {
  const x = -12.4,
    y = 1.7,
    f = Z - 0.15; // front of the door
  p.box(CABINET, GREY, [x, y, Z - 0.066], [0.68, 0.98, 0.132]);
  p.box(VOID, BLACK, [x, y, f + 0.016], [0.65, 0.95, 0.006]);
  p.box(CABINET, GREY, [x, y, f + 0.006], [0.69, 0.99, 0.014], { r: 0.005 });
  for (const t of [1.36, 2.04]) p.rod(STEEL, ZINC, V(x - 0.35, t - 0.035, f + 0.012), V(x - 0.35, t + 0.035, f + 0.012), 0.009); // prettier-ignore
  for (const t of [1.42, 1.98]) {
    p.rod(STEEL, ZINC, V(x + 0.3, t, f), V(x + 0.3, t, f - 0.008), 0.016, { sides: 16 });
    p.rod(VOID, BLACK, V(x + 0.3, t, f - 0.008), V(x + 0.3, t, f - 0.0085), 0.009, { sides: 3 });
  }
  for (let i = 0; i < 6; i++) {
    const tilt = new THREE.Matrix4().makeRotationX(0.5).setPosition(x, 1.29 + i * 0.026, f - 0.002);
    p.box(CABINET, GREY, [0, 0, 0], [0.26, 0.014, 0.006], { r: 0.002, matrix: tilt });
    p.box(VOID, BLACK, [x, 1.279 + i * 0.026, f - 0.0008], [0.255, 0.008, 0.002]);
  }
  p.plate(x - 0.085, x + 0.085, 1.79, 1.96, f - 0.0025, [0, 0, 0.5, 0.5]);
  p.plate(x - 0.075, x + 0.075, 1.645, 1.755, f - 0.0025, [0.505, 0.075, 0.49, 0.35]);
  m.shadow(x, y - 0.03, 0.66, 0.98, 0.2, 0.62);
  m.stain(x - 0.2, 1.2, 0.2, 0.8);
  // two conduits: up, along the wall under the window, up again between the windows
  for (const [a, y1, b] of [[-12.52, 2.44, -10.3], [-12.33, 2.39, -10.22]]) {
    const z = Z - 0.02,
      s = 0.014;
    p.rod(STEEL, ZINC, V(a, 2.185, z - 0.03), V(a, 2.215, z - 0.03), 0.023, { sides: 6 });
    p.run(STEEL, ZINC, [V(a, 2.2, z - 0.03), V(a, 2.3, z - 0.03), V(a, 2.33, z), V(a, y1, z)], s, 0.012);
    p.run(STEEL, ZINC, [V(a, y1 - 0.02, z), V(a, y1, z), V(b, y1, z), V(b, 7.98, z)], s, 0.018);
    m.shadow((a + b) / 2, y1 - 0.02, b - a, 0.012, 0.05, 0.5);
    m.shadow(b, (y1 + 8) / 2, 0.012, 8 - y1, 0.05, 0.5);
  } // prettier-ignore
  for (const c of [-11.9, -11.02]) clip(p, c, 2.415, 0.03, 0.12);
  for (const c of [2.95, 3.9, 4.72, 5.75, 6.9]) clip(p, -10.26, c, 0.16, 0.022);
}
const clip = (p, x, y, w, h) => p.box(STEEL, ZINC, [x, y, Z - 0.02], [w, h, 0.034], { r: 0.002 });

function openCabinet(p, m) {
  const x = 6,
    y = 1.7,
    f = Z - 0.15,
    t = 0.012;
  p.box(CABINET, GREY, [x, y, Z - 0.008], [0.69, 0.99, 0.012], { shade: 0.5 });
  for (const s of [-1, 1]) {
    p.box(CABINET, GREY, [x + s * 0.342, y, Z - 0.075], [t, 1, 0.15], { shade: 0.8 });
    p.box(CABINET, GREY, [x, y + s * 0.494, Z - 0.075], [0.672, t, 0.15], { shade: s > 0 ? 0.55 : 0.85 });
    p.box(CABINET, GREY, [x + s * 0.325, y, f + 0.004], [0.03, 0.98, 0.006], { r: 0.002 });
  }
  // the mounting plate: everything was stripped out, only the rails and the screw holes are left
  const back = Z - 0.03;
  p.box(CABINET, '#9a988c', [x, y, back], [0.56, 0.84, 0.006], { shade: 0.55 });
  for (const ry of [1.94, 1.66])
    p.box(STEEL, '#8d8c88', [x, ry, back - 0.009], [0.5, 0.035, 0.008], { shade: 0.6, r: 0.001 });
  for (const [a, b] of [[0.21, 1.46], [0.135, 1.458], [0.12, 1.385], [0.03, 1.46], [-0.07, 1.39], [-0.2, 1.33]])
    p.rod(VOID, BLACK, V(x + a, b, back), V(x + a, b, back - 0.0036), 0.005, { sides: 8 }); // prettier-ignore
  // the door is folded back against the wall
  const leaf = new THREE.Matrix4().makeRotationY(0.24).setPosition(x + 0.35, y, f + 0.004);
  p.box(CABINET, GREY, [0.345, 0, 0], [0.69, 0.99, 0.014], { matrix: leaf, r: 0.005 });
  for (const s of [-1, 1]) {
    p.box(CABINET, GREY, [0.345 + s * 0.32, 0, -0.012], [0.012, 0.93, 0.016], { matrix: leaf, r: 0.002 });
    p.box(CABINET, GREY, [0.345, s * 0.46, -0.012], [0.63, 0.012, 0.016], { matrix: leaf, r: 0.002 });
    p.rod(STEEL, ZINC, V(x + 0.35, y + s * 0.34 - 0.035, f), V(x + 0.35, y + s * 0.34 + 0.035, f), 0.009);
  }
  m.shadow(x, y - 0.03, 0.68, 0.98, 0.2, 0.62);
  m.shadow(x + 0.68, y - 0.06, 0.52, 0.86, 0.24, 0.55);
  m.stain(x - 0.12, 1.2, 0.3, 0.9);
  // conduits straight up between the windows
  for (const a of [5.73, 5.8]) {
    p.rod(STEEL, ZINC, V(a, 2.19, Z - 0.02), V(a, 2.22, Z - 0.02), 0.019, { sides: 6 });
    p.rod(STEEL, ZINC, V(a, 2.2, Z - 0.02), V(a, 7.98, Z - 0.02), 0.014);
    m.shadow(a, 5.1, 0.012, 5.8, 0.05, 0.5);
  }
  for (const c of [2.55, 3.62, 4.5, 5.66, 6.95]) clip(p, 5.765, c, 0.15, 0.022);
}

// ---- pipes ----
function flange(p, x, y, z, r) {
  for (const s of [-1, 1]) p.rod(PIPE, BROWN, V(x + s * 0.004, y, z), V(x + s * 0.024, y, z), r, { sides: 28 });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2,
      c = [y + Math.cos(a) * r * 0.82, z + Math.sin(a) * r * 0.82];
    p.rod(STEEL, ZINC, V(x - 0.038, ...c), V(x + 0.038, ...c), 0.0095, { sides: 6 });
  }
}
function overhead(p, m, side, pieces, flanges, holders) {
  const y = 6.55,
    z = side * 13.6,
    r = 0.08;
  for (const [a, b] of pieces) {
    p.rod(PIPE, BROWN, V(a, y, z), V(b, y, z), r, { sides: 24, caps: false });
    for (const [e, s] of [[a, 1], [b, -1]]) p.rod(VOID, BLACK, V(e + s * 0.012, y, z), V(e + s * 0.02, y, z), r * 0.98, { sides: 24 }); // prettier-ignore
    m.shadow((a + b) / 2, y - 0.16, b - a, 0.05, 0.42, 0.3, side);
  }
  for (const x of flanges) {
    flange(p, x, y, z, 0.135);
    m.stain(x, y - 0.25, 0.16, 0.9, side);
  }
  // brackets: an angle in the wall with a brace, a strap over the pipe
  for (const x of holders) {
    const wall = side * Z,
      end = side * 13.48;
    p.box(STEEL, BROWN, [x, y - r - 0.006, (wall + end) / 2], [0.05, 0.008, 0.52], { r: 0.002 });
    p.box(STEEL, BROWN, [x + 0.021, y - r - 0.03, (wall + end) / 2], [0.008, 0.045, 0.52], { r: 0.002 });
    p.rod(STEEL, BROWN, V(x, y - 0.5, wall), V(x, y - r - 0.02, side * 13.56), 0.013, { sides: 6 });
    const strap = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * Math.PI;
      return V(x, y + Math.sin(a) * (r + 0.006), z + Math.cos(a) * (r + 0.006));
    });
    if (pieces.some(([a, b]) => x > a && x < b)) p.tube(STEEL, ZINC, new THREE.CatmullRomCurve3(strap), 0.007, { n: 16, sides: 6 }); // prettier-ignore
    m.stain(x, y - 0.5, 0.05, 0.5, side);
  }
}
function water(p, m) {
  const y = 2.7,
    z = 13.88,
    r = 0.038,
    tee = -9.55;
  p.rod(PIPE, RED, V(-ROOM.x, y, z), V(-4.15, y, z), r, { sides: 18 });
  m.shadow((-ROOM.x - 4.15) / 2, y - 0.05, 15.85, 0.02, 0.15, 0.5);
  for (const x of [-16.35, -13.2, -6.6])
    p.rod(PIPE, RED, V(x - 0.035, y, z), V(x + 0.035, y, z), r + 0.011, { sides: 18 });
  for (const x of [-19.2, -17.15, -14.6, -11.75, -8.1, -5.2]) {
    p.box(STEEL, BROWN, [x, y, (z + Z) / 2 + 0.02], [0.03, 0.03, 0.1], { r: 0.002 });
    p.rod(STEEL, BROWN, V(x - 0.013, y, z), V(x + 0.013, y, z), r + 0.005, { sides: 18 });
  }
  // a branch goes down to the floor through a valve
  p.rod(PIPE, RED, V(tee - 0.06, y, z), V(tee + 0.06, y, z), r + 0.012, { sides: 18 });
  p.rod(PIPE, RED, V(tee, y, z), V(tee, y - 0.075, z), r + 0.012, { sides: 18 });
  p.rod(PIPE, RED, V(tee, y, z), V(tee, 0, z), r, { sides: 18 });
  p.rod(STEEL, BROWN, V(tee, 0, z), V(tee, 0.014, z), 0.085, { sides: 20 });
  m.shadow(tee + 0.02, 1.3, 0.02, 2.6, 0.14, 0.5);
  for (const c of [2.05, 0.42]) {
    p.box(STEEL, BROWN, [tee, c, (z + Z) / 2 + 0.02], [0.03, 0.03, 0.1], { r: 0.002 });
    p.rod(STEEL, BROWN, V(tee, c - 0.013, z), V(tee, c + 0.013, z), r + 0.005, { sides: 18 });
  }
  const v = 1.12;
  p.rod(PIPE, BROWN, V(tee, v - 0.075, z), V(tee, v, z), 0.045, { r2: 0.062, sides: 20 });
  p.rod(PIPE, BROWN, V(tee, v, z), V(tee, v + 0.075, z), 0.062, { r2: 0.045, sides: 20 });
  for (const s of [-1, 1]) p.rod(PIPE, BROWN, V(tee, v + s * 0.07, z), V(tee, v + s * 0.105, z), 0.054, { sides: 6 });
  p.rod(PIPE, BROWN, V(tee, v, z), V(tee, v, z - 0.1), 0.038, { r2: 0.03, sides: 16 });
  p.rod(PIPE, BROWN, V(tee, v, z - 0.09), V(tee, v, z - 0.115), 0.034, { sides: 6 });
  p.rod(STEEL, ZINC, V(tee, v, z - 0.1), V(tee, v, z - 0.175), 0.008);
  // handwheel
  const w = z - 0.165,
    ring = Array.from({ length: 24 }, (_, i) => V(tee + 0.078 * Math.cos(i * 0.2618), v + 0.078 * Math.sin(i * 0.2618), w)); // prettier-ignore
  p.tube(PIPE, '#7c2c22', new THREE.CatmullRomCurve3(ring, true), 0.0085, { n: 32, sides: 8 });
  p.rod(PIPE, '#7c2c22', V(tee, v, w + 0.01), V(tee, v, w - 0.012), 0.02);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566 + 0.4;
    p.rod(PIPE, '#7c2c22', V(tee, v, w), V(tee + 0.076 * Math.cos(a), v + 0.076 * Math.sin(a), w), 0.0065, {
      sides: 6,
    });
  }
  m.shadow(tee, v - 0.03, 0.08, 0.1, 0.12, 0.4);
  m.stain(tee, v - 0.08, 0.12, 1);
  m.stain(-13.2, y - 0.04, 0.08, 1.1);
}

export function fittingMesh(p, name, tLabel = null) {
  const mesh = new THREE.Mesh(
    p.geometry(),
    new THREE.ShaderMaterial({
      defines: { FITTING: 1 },
      vertexShader: VS_DYN,
      fragmentShader: FS_DYN,
      uniforms: { ...U, uVM: { value: 0 }, uMask: { value: 1 }, tLabel: { value: tLabel } },
    }),
  );
  mesh.name = name; // names are used by test/gpu.mjs
  mesh.frustumCulled = false;
  return mesh;
}

export function fittings(scene) {
  const make = (name, build) => {
    const p = new Parts(),
      m = new Marks();
    build(p, m);
    const mesh = fittingMesh(p, name, labels);
    const marks = m.mesh();
    marks.frustumCulled = false;
    scene.add(mesh, marks);
  };
  const labels = signs();
  if (shown('panels'))
    make('door and cabinets', (p, m) => {
      door(p, m);
      closedCabinet(p, m);
      openCabinet(p, m);
    });
  if (shown('pipes'))
    make('pipes', (p, m) => {
      const X = ROOM.x;
      overhead(p, m, 1, [[-X, X]], [-14.2, -8.35, -1.6, 4.7, 11.3, 16.1], [-18.6, -15, -10.6, -5.5, -0.4, 5.3, 9.6, 14.7, 18.9]); // prettier-ignore
      // a piece of the north pipe is gone, the brackets are still there
      overhead(p, m, -1, [[-X, 0.6], [4.35, X]], [-16.9, -11.2, -5.3, 0.58, 7.4, 13.6], [-18.2, -13.6, -8.9, -2.7, 0.1, 2.5, 5.2, 10.4, 15.5, 19]); // prettier-ignore
      water(p, m);
    });
}
