// Soft shadows of one object on itself and on the floor. For every point of a small grid around it: how much of the
// light still arrives, and from which side. Built at start-up from a few boxes that stand for the object.
import * as THREE from 'three';

const DIRS = 56,
  FLOOR = 0.2; // light that comes back from the floor, compared with the light from windows and roof

// boxes: [x0, y0, z0, x1, y1, z1, how much light passes]; lo and hi: corners of the grid
export function occlusion(boxes, lo, hi, cell) {
  const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 1),
    data = new Uint8Array(n[0] * n[1] * n[2] * 4);
  const dirs = Array.from({ length: DIRS }, (_, i) => {
    const y = 1 - (2 * i + 1) / DIRS,
      a = i * 2.39996,
      r = Math.sqrt(1 - y * y);
    return [r * Math.cos(a), y, r * Math.sin(a)].map((v) => v || 1e-6);
  });
  const see = (x, y, z, d) => {
    let light = d[1] > 0 ? 1 : FLOOR;
    for (const b of boxes) {
      let near = 0,
        far = 9;
      for (let k = 0; k < 3; k++) {
        const p = k === 0 ? x : k === 1 ? y : z,
          a = (b[k] - p) / d[k],
          c = (b[k + 3] - p) / d[k];
        near = Math.max(near, Math.min(a, c));
        far = Math.min(far, Math.max(a, c));
      }
      if (near < far) light *= b[6] ?? 0;
      if (!light) break;
    }
    return light;
  };
  const gather = (x, y, z) => {
    const s = [0, 0, 0, 0];
    for (const d of dirs) {
      const l = see(x, y, z, d) / DIRS;
      s[0] += l * d[0];
      s[1] += l * d[1];
      s[2] += l * d[2];
      s[3] += l;
    }
    return s;
  };
  let o = 0;
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) {
        const s = gather(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
        for (let c = 0; c < 3; c++) data[o++] = Math.round((s[c] + 0.5) * 255);
        data[o++] = Math.round(s[3] * 255);
      }
  const t = new THREE.Data3DTexture(data, ...n);
  t.format = THREE.RGBAFormat;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return {
    tOcc: { value: t },
    uOccLo: { value: new THREE.Vector3(...lo) },
    uOccN: { value: new THREE.Vector3(...n.map((v) => v * cell)) },
    uOccCell: { value: cell },
  };
}

// The share of light left at P for a surface that looks along N, 1 in the open
export const OCCLUSION = /* glsl */ `
uniform highp sampler3D tOcc; uniform vec3 uOccLo, uOccN; uniform float uOccCell;
float arrives(vec3 P, vec3 N){
  vec4 s = texture(tOcc, (P - uOccLo + .5 * uOccCell) / uOccN); vec3 d = s.xyz - .5;
  return clamp((s.w + 2. * dot(d, N)) / (${((1 + FLOOR) / 2).toFixed(3)} + ${((1 - FLOOR) / 2).toFixed(3)} * N.y), 0., 1.); }
`;
