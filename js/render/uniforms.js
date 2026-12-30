// Baked light and noise textures, and the uniforms shared by all materials
import * as THREE from 'three';
import { AW, AH, PV, SHOW } from '../level.js';

const { LM, PR } = await import(SHOW ? `../stage/${SHOW.join('-') || 'empty'}.js` : '../lightdata.js');

// ---- baked data ----
function decode(b64) {
  const s = atob(b64),
    n = s.length / 4,
    out = new Uint16Array(n * 4),
    H = THREE.DataUtils.toHalfFloat,
    one = H(1);
  for (let i = 0; i < n; i++) {
    const e = s.charCodeAt(i * 4 + 3),
      k = e ? 2 ** (e - 128) / 255 : 0;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = H(s.charCodeAt(i * 4 + c) * k);
    out[i * 4 + 3] = one;
  }
  return out;
}
const tLM = new THREE.DataTexture(decode(LM), AW, AH, THREE.RGBAFormat, THREE.HalfFloatType);
tLM.minFilter = tLM.magFilter = THREE.LinearFilter;
tLM.needsUpdate = true;
const tPR = new THREE.Data3DTexture(decode(PR), PV.nx, PV.ny, PV.nz * 6);
tPR.format = THREE.RGBAFormat;
tPR.type = THREE.HalfFloatType;
tPR.minFilter = tPR.magFilter = THREE.LinearFilter;
tPR.needsUpdate = true;

// tiling noise: r stains, g detail, b cracks, a fine grain
function noiseTex() {
  const S = 256,
    d = new Uint8Array(S * S * 4);
  let sd = 7;
  const R = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
  const layer = (p) => {
    const g = Float32Array.from({ length: p * p }, R),
      o = new Float32Array(S * S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x / S) * p,
          v = (y / S) * p,
          i = u | 0,
          j = v | 0;
        let a = u - i,
          b = v - j;
        a = a * a * (3 - 2 * a);
        b = b * b * (3 - 2 * b);
        const q = (m, n) => g[(n % p) * p + (m % p)];
        o[y * S + x] =
          (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b;
      }
    return o;
  };
  const f = (ps, rid) => {
    const L = ps.map(layer),
      o = new Float32Array(S * S);
    let w = 0;
    ps.forEach((_, k) => {
      const a = 0.55 ** k;
      w += a;
      for (let i = 0; i < o.length; i++) o[i] += a * (rid ? 1 - Math.abs(L[k][i] * 2 - 1) : L[k][i]);
    });
    let lo = 9,
      hi = -9;
    for (let i = 0; i < o.length; i++) {
      o[i] /= w;
      lo = Math.min(lo, o[i]);
      hi = Math.max(hi, o[i]);
    }
    return o.map((v) => (v - lo) / (hi - lo));
  };
  const ch = [f([4, 8, 16, 32, 64]), f([8, 16, 32, 64, 128]), f([6, 12, 24, 48], true), f([128, 256])];
  for (let i = 0; i < S * S; i++) for (let c = 0; c < 4; c++) d[i * 4 + c] = ch[c][i] * 255;
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}
export const tNoise = noiseTex();

export const U = {
  // shared by all materials
  tLM: { value: tLM },
  tPR: { value: tPR },
  tNoise: { value: tNoise },
  tExp: { value: null }, // exposure of the previous frame, set by Post
  uTime: { value: 0 },
  uFlashP: { value: new THREE.Vector3() },
  uFlashC: { value: new THREE.Vector3() },
  uTorchP: { value: new THREE.Vector3() },
  uTorchD: { value: new THREE.Vector3(0, 0, -1) },
  uTorchI: { value: 0 },
};
