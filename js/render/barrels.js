// Steel drums: a lathe shape with dents; paint, rust and labels are in the BARREL part of FS_DYN
import * as THREE from 'three';
import { cyls } from '../level.js';
import { U } from './uniforms.js';
import { VS_DYN, FS_DYN } from './shaders.js';
import { OIL_LABEL } from './papers.js';

const SEG = 48,
  R = 0.283, // the wall; the rims and hoops stick out
  LID = 0.862;
// what is on every barrel, in the order of cyls: 0 nothing, 1 a painted band, 2 a label
const MARKS = [2, 0, 0, 1, 0, 0, 0, 0, 1];

let seed = 77;
const rnd = (a, b) => a + (b - a) * ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// [radius, height] from the bottom edge to the middle of the lid
const PROFILE = [[0.274, 0], [0.288, 0.003], [0.291, 0.01], [0.289, 0.018], [R, 0.024]]; // prettier-ignore
for (let y = 0.05; y < 0.85; y += 0.025) {
  const hoop = Math.max(...[0.3, 0.58].map((h) => Math.max(0, 1 - Math.abs(y - h) / 0.03)));
  PROFILE.push([R + 0.011 * Math.sin((hoop * Math.PI) / 2), y]);
}
PROFILE.push([R, 0.856], [0.289, 0.862], [0.291, 0.87], [0.289, 0.878], [0.283, 0.88], [0.279, 0.876], [0.278, 0.866], [0.272, LID], [0.262, LID], [0.13, LID], [0, LID]); // prettier-ignore
const bung = (r) => [[r, LID - 0.002], [r, LID + 0.008], [r - 0.004, LID + 0.011], [0, LID + 0.011]]; // prettier-ignore

export function barrels(scene, labels) {
  const pos = [],
    nor = [],
    col = [],
    mark = [],
    kind = [],
    index = [];
  const lathe = (profile, c, i, turn, ox, oz, seg, dent) => {
    const base = pos.length / 3,
      rows = profile.length,
      p = [];
    for (const [r, y] of profile)
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2,
          q = r - dent(a, y) * Math.min(1, r / R) ** 6;
        p.push(new THREE.Vector3(ox + q * Math.cos(a), y, oz + q * Math.sin(a)));
      }
    const n = p.map(() => new THREE.Vector3()),
      u = new THREE.Vector3(),
      v = new THREE.Vector3();
    const tri = (a, b, d) => {
      u.subVectors(p[b], p[a]).cross(v.subVectors(p[d], p[a]));
      for (const k of [a, b, d]) n[k].add(u);
      index.push(base + a, base + b, base + d);
    };
    for (let j = 0; j < rows - 1; j++)
      for (let k = 0; k < seg; k++) {
        const a = j * seg + k,
          b = j * seg + ((k + 1) % seg);
        tri(a, a + seg, b);
        tri(b, a + seg, b + seg);
      }
    p.forEach((q, k) => {
      pos.push(c.x + q.x, c.y + q.y, c.z + q.z);
      if (profile[(k / seg) | 0][0] === 0) nor.push(0, 1, 0);
      else nor.push(...n[k].normalize().toArray());
      col.push(...c.col);
      mark.push(c.x, c.z, (i * 0.618) % 1, turn);
      kind.push(MARKS[i]);
    });
  };
  const shadow = [];
  cyls.forEach((c, i) => {
    // the label looks into the hall
    const turn = Math.atan2(-c.z, -c.x) + rnd(-0.4, 0.4),
      dents = Array.from({ length: 5 }, () => [rnd(0, 6.28), rnd(0.05, 0.85), rnd(0.05, 0.13), rnd(0.003, 0.02)]);
    const dent = (a, y) =>
      dents.reduce((s, [b, h, size, deep]) => {
        const d = Math.abs(((a - b + 9.4248) % 6.2832) - 3.1416) * R;
        return s + deep * Math.exp(-(d * d + (y - h) ** 2) / (size * size));
      }, 0);
    lathe(PROFILE, c, i, turn, 0, 0, SEG, dent);
    const a = rnd(0, 6.28);
    for (const [r, s] of [[0.034, 1], [0.019, -1]]) lathe(bung(r), c, i, turn, s * 0.2 * Math.cos(a), s * 0.2 * Math.sin(a), 16, () => 0); // prettier-ignore
    const g = new THREE.PlaneGeometry(1.2, 1.2);
    shadow.push(g.rotateX(-Math.PI / 2).translate(c.x, 0.004, c.z));
  });
  const g = new THREE.BufferGeometry();
  const A = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
  A('position', pos, 3);
  A('normal', nor, 3);
  A('aCol', col, 3);
  A('aM', new Array((pos.length / 3) * 2).fill(0.5), 2);
  A('aB', mark, 4);
  A('aKind', kind, 1);
  g.setIndex(index);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      defines: { BARREL: 1 },
      vertexShader: VS_DYN,
      fragmentShader: FS_DYN,
      uniforms: {
        ...U,
        uVM: { value: 0 },
        uMask: { value: 1 },
        tLabel: { value: labels },
        uSlot: { value: OIL_LABEL },
      },
    }),
  );
  m.name = 'barrels';
  m.frustumCulled = false;
  scene.add(m);

  // They are not in the baked light, so the floor under them is darkened here. Multiplies the picture, keeps alpha.
  const mat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vU; void main(){ vU = uv * 1.2 - .6; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vU; void main(){ float d = max(length(vU) - ${R}, 0.); gl_FragColor = vec4(vec3(1. - .75 * exp(-d * 14.) * smoothstep(.31, .1, d)), 1.); }`,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -12,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  shadow.forEach((s) => {
    const q = new THREE.Mesh(s, mat);
    q.name = 'barrel shadows';
    q.renderOrder = 0.7; // after the floor and the papers
    scene.add(q);
  });
}
