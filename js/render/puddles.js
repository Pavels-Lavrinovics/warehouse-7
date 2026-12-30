// Where puddles are, for the sound of footsteps. The shader of the floor decides that, so it is asked
// once at start-up: it draws the floor from above into a small map.
import * as THREE from 'three';
import { ROOM } from '../level.js';
import { U } from './uniforms.js';
import { VS_WATER, FS_WATER } from './shaders.js';

const CELL = 0.05; // metres

export function puddleMap(renderer) {
  const w = Math.round((ROOM.x * 2) / CELL),
    h = Math.round((ROOM.z * 2) / CELL),
    target = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }),
    px = new Uint8Array(w * h * 4),
    quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ vertexShader: VS_WATER, fragmentShader: FS_WATER, uniforms: U, depthTest: false }),
    );
  quad.frustumCulled = false;
  renderer.setRenderTarget(target);
  renderer.render(quad, new THREE.Camera());
  renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
  renderer.setRenderTarget(null);
  target.dispose();
  quad.geometry.dispose();
  quad.material.dispose();
  const wet = new Uint8Array(w * h);
  for (let i = 0; i < wet.length; i++) wet[i] = px[i * 4] > 127;
  // is there a puddle under a foot standing on the floor here
  return ({ x, y = 0, z }) => {
    const i = Math.floor((x + ROOM.x) / CELL),
      j = Math.floor((z + ROOM.z) / CELL);
    return y < 0.1 && i >= 0 && j >= 0 && i < w && j < h && wet[j * w + i] === 1;
  };
}
