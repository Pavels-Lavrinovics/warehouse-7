// Flat pictures on the walls and the floor: graffiti and paper
import * as THREE from 'three';
import { boxes, SHOW } from '../level.js';

export function decalTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.premultiplyAlpha = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

// A rectangle on a wall: the box it lies on and its corners in the world and in the texture.
// The place is [axis of the wall's normal, side, coordinate of the wall, place along it, height, width],
// on the floor it is [1, 1, 0, x, z, width] and the top of the picture points to -z.
export function onWall([ax, s, at, along, y, w], ratio, uv) {
  const o = ax === 0 ? 2 : 0,
    t = ax === 1 ? 2 : 1,
    h = (w * ratio) / 2,
    i = boxes.findIndex(
      (b) =>
        b.vis &&
        Math.abs((s > 0 ? b.b : b.a)[ax] - at) < 1e-3 &&
        b.a[o] <= along - w / 2 && b.b[o] >= along + w / 2 && b.a[t] <= y - h && b.b[t] >= y + h, // prettier-ignore
    );
  if (i < 0 && SHOW) return null; // the thing it is stuck to is hidden
  if (i < 0) throw new Error(`a picture hangs off a wall at ${[ax, at, along]}`);
  const flip = ax === 0 ? -s : s; // text reads from left to right for someone facing the wall
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([p, q]) => {
    const pos = [0, 0, 0];
    pos[ax] = at;
    pos[o] = along + (p * w) / 2;
    pos[t] = y + (ax === 1 ? -q : q) * h;
    return { pos, uv: [uv[0] + ((p * flip + 1) / 2) * uv[2], uv[1] + ((q + 1) / 2) * uv[3]] };
  });
  return { i, ax, s, corners };
}
