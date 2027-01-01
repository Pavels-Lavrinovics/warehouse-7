// Material and geometry helpers for everything that is not a level box
import * as THREE from 'three';
import { U } from './uniforms.js';
import { VS_DYN, FS_DYN } from './shaders.js';

export const dynMat = (o = {}) =>
  new THREE.ShaderMaterial({
    vertexShader: VS_DYN,
    fragmentShader: FS_DYN,
    uniforms: { ...U, uVM: { value: o.vm ? 1 : 0 }, uMask: { value: o.vm ? 0 : 1 } },
    side: o.side ?? THREE.FrontSide,
  });
export const worldDyn = dynMat({ side: THREE.DoubleSide });

// a shadow drawn over the floor: multiplies the picture, keeps the motion blur mask in alpha
export const shadowMat = (fragmentShader, uniforms = {}, declare = '', pass = '') =>
  new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vU; varying vec3 vP; ${declare} void main(){ vU = uv; vP = position; ${pass} gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader,
    uniforms,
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

// gives a geometry its colour and material (roughness, metalness), drops unused attributes
export function paint(g, hex, rough = 0.8, metal = 0) {
  if (g.index) g = g.toNonIndexed();
  g.computeVertexNormals();
  const c = new THREE.Color(hex),
    n = g.attributes.position.count,
    C = new Float32Array(n * 3),
    M = new Float32Array(n * 2); // Color is already linear
  for (let i = 0; i < n; i++) {
    C.set([c.r, c.g, c.b], i * 3);
    M.set([rough, metal], i * 2);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', g.attributes.position);
  o.setAttribute('normal', g.attributes.normal);
  o.setAttribute('aCol', new THREE.BufferAttribute(C, 3));
  o.setAttribute('aM', new THREE.BufferAttribute(M, 2));
  return o;
}
export function merge(gs) {
  const o = new THREE.BufferGeometry();
  for (const [k, s] of [
    ['position', 3],
    ['normal', 3],
    ['aCol', 3],
    ['aM', 2],
  ]) {
    const L = gs.reduce((a, g) => a + g.attributes[k].array.length, 0),
      A = new Float32Array(L);
    let p = 0;
    for (const g of gs) {
      A.set(g.attributes[k].array, p);
      p += g.attributes[k].array.length;
    }
    o.setAttribute(k, new THREE.BufferAttribute(A, s));
  }
  return o;
}
