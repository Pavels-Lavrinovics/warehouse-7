// The old forklift. Its simple boxes in level.js stay for collision and baked light, this is what is seen.
// x is measured from the middle of the machine, y and z are world coordinates; the forks point to -z.
import * as THREE from 'three';
import { FORKLIFT } from '../level.js';
import { U } from './uniforms.js';
import { VS_DYN, FS_DYN } from './shaders.js';
import { shadowMat } from './materials.js';
import { decalTexture } from './decals.js';
import { occlusion, OCCLUSION } from './occlusion.js';

// materials, see machine() in shaders.js
const PAINT = 0,
  WEIGHT = 1,
  FRAME = 2,
  STEEL = 3,
  RUBBER = 4,
  VINYL = 5,
  CHROME = 6,
  CHAIN = 7,
  LAMP = 8;
const COLORS = ['#b98c12', '#3f4240', '#272827', '#4a4744', '#1c1c1c', '#26231f', '#9a9a98', '#2e2b28', '#a9aa9f'];

// what blocks the light, x from the middle: [x0, y0, z0, x1, y1, z1, how much passes]
const SOLID = [
  [-0.54, 0.6, 1.66, 0.54, 1.08, 1.92],
  [-0.54, 0.34, 2.15, 0.54, 1, 2.93],
  [-0.35, 0.22, 1.7, 0.35, 0.62, 3.4],
  [-0.54, 0.55, 2.93, 0.54, 1.44, 3.54],
  [-0.24, 1.02, 2.27, 0.24, 1.15, 2.73],
  [-0.23, 1.12, 2.68, 0.23, 1.57, 2.83],
  [-0.5, 2.1, 1.75, 0.5, 2.16, 3.45, 0.55], // the roof is a grille
  [-0.41, 0.06, 1.4, -0.29, 2.6, 1.53],
  [0.29, 0.06, 1.4, 0.41, 2.6, 1.53],
  [-0.12, 0.1, 1.42, 0.12, 2.5, 1.5, 0.4],
  [-0.46, 0.14, 1.33, 0.46, 0.6, 1.4, 0.2],
  [-0.46, 0.6, 1.35, 0.46, 1.18, 1.39, 0.75],
  [-0.35, 0.075, 0.2, -0.23, 0.13, 1.33],
  [0.23, 0.075, 0.2, 0.35, 0.13, 1.33],
  ...[-0.48, 0.48].flatMap((x) => [
    [x - 0.1, 0.05, 1.7, x + 0.1, 0.5, 2.1],
    [x - 0.1, 0, 1.82, x + 0.1, 0.55, 1.98],
    [x - 0.09, 0.05, 3.02, x + 0.09, 0.45, 3.38],
    [x - 0.09, 0, 3.13, x + 0.09, 0.5, 3.27],
  ]),
];

// signs on the paint: a number on the sides, the load on the back
function signs() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1b1a18';
  g.font = 'bold 190px "Arial Narrow", Arial, sans-serif';
  g.fillText('03', 128, 132);
  g.fillStyle = '#c9c4b4';
  g.font = 'bold 110px "Arial Narrow", Arial, sans-serif';
  g.fillText('2,0 t', 384, 132);
  return decalTexture(c);
}

export function forklift(scene) {
  const pos = [],
    nor = [],
    col = [],
    kind = [];
  const M = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    UP = new THREE.Vector3(0, 1, 0),
    ONE = new THREE.Vector3(1, 1, 1),
    V = (x, y, z) => new THREE.Vector3(x, y, z);
  const add = (geo, k, smooth) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!smooth) g.computeVertexNormals();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    const c = new THREE.Color(COLORS[k]);
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      kind.push(k);
    }
  };
  // a box with cut edges; the centre, the size, the turn around x
  const box = (k, x, y, z, w, h, d, cut = 0.008, tilt = 0) => {
    const b = Math.min(cut, w * 0.3, h * 0.3, d * 0.3),
      s = new THREE.Shape();
    s.moveTo(-w / 2 + b, -h / 2 + b).lineTo(w / 2 - b, -h / 2 + b).lineTo(w / 2 - b, h / 2 - b).lineTo(-w / 2 + b, h / 2 - b); // prettier-ignore
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 1 });
    add(
      g
        .translate(0, 0, -d / 2 + b)
        .rotateX(tilt)
        .translate(x, y, z),
      k,
    );
  };
  // a side view [z, y] stretched across the machine
  const side = (k, draw, width, cut, x = 0) => {
    const s = new THREE.Shape();
    draw(s);
    const g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * cut, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 2, curveSegments: 14 }); // prettier-ignore
    add(
      g
        .translate(0, 0, -width / 2 + cut)
        .rotateY(-Math.PI / 2)
        .translate(x, 0, 0),
      k,
    );
  };
  const rod = (k, a, b, r, seg = 12) => {
    const d = b.clone().sub(a),
      g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    M.compose(a.clone().add(b).multiplyScalar(0.5), Q.setFromUnitVectors(UP, d.normalize()), ONE);
    add(g.applyMatrix4(M), k, true);
  };

  // body: dashboard, floor for the feet, engine cover, arches over the wheels
  side(PAINT, (s) => {
    s.moveTo(1.67, 0.6).lineTo(1.66, 1.02).lineTo(1.7, 1.1).lineTo(1.84, 1.1).lineTo(1.9, 0.98).lineTo(1.95, 0.64);
    s.lineTo(2.13, 0.64).lineTo(2.17, 0.95).lineTo(2.22, 1).lineTo(2.92, 1.02).lineTo(2.92, 0.36);
    s.lineTo(2.3, 0.3).lineTo(2.235, 0.34).absarc(1.9, 0.275, 0.34, 0.2, Math.PI * 0.8, false);
  }, 1.08, 0.022); // prettier-ignore
  box(FRAME, 0, 0.38, 2.55, 0.7, 0.36, 1.75); // underside
  box(FRAME, 0, 0.68, 2.05, 0.96, 0.02, 0.24); // foot plate
  for (const s of [-1, 1]) {
    box(FRAME, s * 0.545, 0.36, 2.42, 0.1, 0.03, 0.3); // step
    box(PAINT, s * 0.543, 0.74, 2.55, 0.012, 0.36, 0.56, 0.005); // side door of the engine
    for (let i = 0; i < 5; i++) box(FRAME, s * 0.55, 0.87 - i * 0.03, 2.72, 0.008, 0.012, 0.16, 0.002);
    box(FRAME, s * 0.552, 0.78, 2.32, 0.014, 0.03, 0.05, 0.004); // latch
  }
  // counterweight: one heavy casting, rounded at the back
  side(WEIGHT, (s) => {
    s.moveTo(2.93, 0.62).lineTo(2.93, 1.4).lineTo(2.99, 1.45).lineTo(3.3, 1.45);
    s.bezierCurveTo(3.5, 1.44, 3.56, 1.3, 3.57, 1.05).lineTo(3.57, 0.42).lineTo(3.52, 0.34).lineTo(3.5, 0.34);
    s.absarc(3.2, 0.25, 0.32, 0.28, Math.PI * 0.82, false);
  }, 1.08, 0.05); // prettier-ignore
  box(FRAME, 0, 0.62, 3.57, 0.22, 0.14, 0.05); // tow hitch
  rod(STEEL, V(0, 0.52, 3.585), V(0, 0.74, 3.585), 0.014);
  rod(FRAME, V(0.4, 1.35, 3.1), V(0.4, 1.98, 3.02), 0.028); // exhaust
  for (const s of [-1, 1]) {
    rod(FRAME, V(s * 0.4, 1.12, 3.52), V(s * 0.4, 1.12, 3.555), 0.045, 18);
    rod(LAMP, V(s * 0.4, 1.12, 3.54), V(s * 0.4, 1.12, 3.562), 0.036, 18);
  }

  // seat, steering wheel, levers
  box(VINYL, 0, 1.09, 2.5, 0.48, 0.13, 0.46, 0.035);
  box(VINYL, 0, 1.35, 2.75, 0.46, 0.46, 0.11, 0.035, 0.16);
  rod(FRAME, V(0, 1.02, 1.8), V(0, 1.29, 1.97), 0.022);
  add(new THREE.TorusGeometry(0.17, 0.014, 8, 28).rotateX(Math.PI / 2 - 0.56).translate(0, 1.3, 1.98), RUBBER, true);
  for (const a of [0.5, 2.6, 4.7]) rod(FRAME, V(0, 1.29, 1.975), V(0.165 * Math.cos(a), 1.3 - 0.165 * Math.sin(a) * 0.53, 1.98 + 0.165 * Math.sin(a) * 0.85), 0.009, 6); // prettier-ignore
  [0.27, 0.34, 0.41].forEach((x, i) => {
    const e = V(x, 1.31, 1.9 + [0.02, -0.03, 0.05][i]);
    rod(STEEL, V(x, 1.08, 1.8), e, 0.007, 6);
    add(new THREE.SphereGeometry(0.021, 10, 8).translate(e.x, e.y, e.z), RUBBER, true);
  });

  // roof over the driver: bent posts and bars with gaps
  for (const s of [-1, 1]) {
    box(FRAME, s * 0.48, 1.6, 1.8, 0.055, 1.02, 0.055);
    box(FRAME, s * 0.48, 1.76, 3.36, 0.055, 0.72, 0.055, 0.008, 0.07);
    box(PAINT, s * 0.49, 2.13, 2.6, 0.06, 0.06, 1.72, 0.012);
    rod(FRAME, V(s * 0.48, 1.85, 1.75), V(s * 0.48, 1.85, 1.69), 0.062, 18); // headlights
    rod(LAMP, V(s * 0.48, 1.85, 1.7), V(s * 0.48, 1.85, 1.683), 0.052, 18);
  }
  for (const z of [1.77, 3.43]) box(PAINT, 0, 2.13, z, 1.04, 0.06, 0.06, 0.012);
  for (let i = 0; i < 6; i++) box(FRAME, (i - 2.5) * 0.15, 2.135, 2.6, 0.03, 0.035, 1.62);

  // mast: outer and inner rails, cross bars, lifting cylinder, chains
  for (const s of [-1, 1]) {
    box(FRAME, s * 0.375, 1.33, 1.46, 0.022, 2.54, 0.13); // the outer rail is a channel
    box(FRAME, s * 0.35, 1.33, 1.518, 0.07, 2.54, 0.016, 0.004);
    box(FRAME, s * 0.35, 1.33, 1.402, 0.07, 2.54, 0.016, 0.004);
    box(STEEL, s * 0.312, 1.36, 1.46, 0.045, 2.42, 0.085); // the inner rail, polished by the rollers
    rod(CHROME, V(s * 0.3, 0.62, 1.5), V(s * 0.3, 0.72, 1.7), 0.018); // tilt cylinder
    box(CHAIN, s * 0.1, 1.5, 1.42, 0.028, 1.95, 0.012, 0.002);
    rod(FRAME, V(s * 0.1 - 0.018, 2.47, 1.44), V(s * 0.1 + 0.018, 2.47, 1.44), 0.05, 18);
  }
  for (const [y, h] of [[2.55, 0.09], [1.5, 0.07], [0.2, 0.14]]) box(FRAME, 0, y, 1.52, 0.72, h, 0.03); // prettier-ignore
  box(STEEL, 0, 2.47, 1.47, 0.58, 0.05, 0.05);
  rod(FRAME, V(0, 0.2, 1.47), V(0, 1.4, 1.47), 0.045, 18);
  rod(CHROME, V(0, 1.4, 1.47), V(0, 2.46, 1.47), 0.03, 14);
  // carriage with the guard for the load
  for (const y of [0.2, 0.52]) box(STEEL, 0, y, 1.365, 0.92, 0.1, 0.035);
  for (const s of [-1, 1]) box(STEEL, s * 0.24, 0.36, 1.385, 0.05, 0.4, 0.03);
  for (let i = 0; i < 6; i++) box(FRAME, (i - 2.5) * 0.17, 0.86, 1.37, 0.025, 0.6, 0.02, 0.004);
  box(FRAME, 0, 1.17, 1.37, 0.92, 0.035, 0.024);
  // forks, thinner towards the tip
  for (const s of [-1, 1])
    side(STEEL, (g) => {
      g.moveTo(1.345, 0.6).lineTo(1.305, 0.6).lineTo(1.3, 0.16).lineTo(1.27, 0.125).lineTo(0.21, 0.1).lineTo(0.2, 0.085).lineTo(1.32, 0.075).lineTo(1.345, 0.1); // prettier-ignore
    }, 0.12, 0.005, s * 0.29); // prettier-ignore

  // wheels: a tyre with lugs, a dished rim with nuts
  const wheel = (s, z, r, w) => {
    const seg = 72,
      half = w / 2,
      grid = [];
    const rows = [[0.58 * r, -half * 0.7], [0.7 * r, -half * 0.95], [0.9 * r, -half], [0.985 * r, -half * 0.86], [r, -half * 0.7], [r, -half * 0.08], [r, half * 0.08], [r, half * 0.7], [0.985 * r, half * 0.86], [0.9 * r, half], [0.7 * r, half * 0.95], [0.58 * r, half * 0.7]]; // prettier-ignore
    for (const [q, x] of rows)
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2,
          gap = q > 0.95 * r && (i + (x > 0 ? 3 : 0)) % 6 < 2 ? 0.014 : 0;
        grid.push([x, (q - gap) * Math.cos(a), (q - gap) * Math.sin(a)]);
      }
    const p = [];
    for (let j = 0; j < rows.length - 1; j++)
      for (let i = 0; i < seg; i++) {
        const a = j * seg + i,
          b = j * seg + ((i + 1) % seg);
        for (const k of [a, b, a + seg, b, b + seg, a + seg]) p.push(...grid[k]);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    add(g.translate(s * 0.48, r, z), RUBBER);
    const rim = [[0, 0.02], [0.2 * r, 0.02], [0.22 * r, 0.005], [0.42 * r, -0.012], [0.5 * r, 0.03], [0.6 * r, 0.038], [0.62 * r, 0.03]].map(([q, y]) => new THREE.Vector2(q, y)); // prettier-ignore
    const dish = new THREE.LatheGeometry(rim, 28).toNonIndexed();
    add(dish.rotateZ((-s * Math.PI) / 2).translate(s * (0.48 + half * 0.45), r, z), PAINT);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3,
        c = V(s * (0.48 + half * 0.45), r + 0.31 * r * Math.cos(a), z + 0.31 * r * Math.sin(a));
      rod(STEEL, c, c.clone().add(V(s * 0.016, 0, 0)), 0.011, 6);
    }
  };
  for (const s of [-1, 1]) {
    wheel(s, 1.9, 0.275, 0.2);
    wheel(s, 3.2, 0.25, 0.18);
  }

  const X = FORKLIFT.x,
    occ = occlusion(
      SOLID.map(([a, b, c, d, e, f, t]) => [a + X, b, c, d + X, e, f, t]),
      [X - 1.5, 0.03, -0.7],
      [X + 1.5, 2.7, 4.6],
      0.12,
    );
  const g = new THREE.BufferGeometry(),
    A = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  A('position', pos, 3);
  A('normal', nor, 3);
  A('aCol', col, 3);
  A('aM', new Array((pos.length / 3) * 2).fill(0.5), 2);
  A('aKind', kind, 1);
  g.translate(FORKLIFT.x, 0, 0);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      defines: { MACHINE: 1 },
      vertexShader: VS_DYN,
      fragmentShader: FS_DYN,
      uniforms: { ...U, ...occ, uVM: { value: 0 }, uMask: { value: 1 }, tLabel: { value: signs() } },
      side: THREE.DoubleSide,
    }),
  );
  m.name = 'forklift';
  m.frustumCulled = false;
  scene.add(m);

  // The baked light of the floor is too coarse for this: the shadow under the machine and where the tyres stand
  const s = new THREE.Mesh(
    new THREE.PlaneGeometry(3, 5.3).rotateX(-Math.PI / 2).translate(X, 0.004, 1.95),
    shadowMat(
      `${OCCLUSION}
varying vec3 vP;
float tyre(vec2 p, vec2 h){ vec2 d = max(abs(p) - h, 0.); return exp(-length(d) * 22.); }
void main(){
  float k = pow(arrives(vP, vec3(0., 1., 0.)), 1.35), x = abs(vP.x - ${X.toFixed(2)}) - .48;
  k *= 1. - .8 * max(tyre(vec2(x, vP.z - 1.9), vec2(.085, .07)), tyre(vec2(x, vP.z - 3.2), vec2(.075, .06)));
  vec2 e = min(vP.xz - uOccLo.xz, vec2(${(X + 1.5).toFixed(2)}, 4.6) - vP.xz);
  gl_FragColor = vec4(vec3(mix(1., k, smoothstep(0., .5, min(e.x, e.y)))), 1.); }`,
      occ,
    ),
  );
  s.name = 'forklift shadow';
  s.renderOrder = 0.7; // after the floor and the papers
  scene.add(s);
}
