// Keyboard, mouse and pointer lock
import { opt } from './settings.js';
import { clamp } from './util.js';

const map = {
  KeyW: 'fwd',
  ArrowUp: 'fwd',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyQ: 'leanL',
  KeyE: 'leanR',
};

// Fills G.inp. In test mode losing focus or the pointer does not pause the game.
export function setupInput(G, view, test) {
  const inp = (G.inp = {
    fire: false,
    ads: false,
    adsT: false,
    fwd: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    crouch: false,
    leanL: false,
    leanR: false,
    jump: false,
  });
  let locked = false,
    free = false,
    mdown = false;
  addEventListener('keydown', (e) => {
    if (G.state !== 'play') {
      if (e.code === 'KeyR' && G.state === 'end') G.begin(true);
      return;
    }
    if (e.metaKey || e.ctrlKey) return;
    if (/Space|Arrow|Tab/.test(e.code)) e.preventDefault();
    if (map[e.code]) {
      inp[map[e.code]] = true;
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyR') G.player.alive ? G.gun.reload() : G.begin(true);
    if (!G.player.alive) return;
    if (e.code === 'KeyC') inp.crouch = !inp.crouch;
    if (e.code === 'KeyF') inp.adsT = !inp.adsT;
    if (e.code === 'KeyV') G.gun.mode();
    if (e.code === 'KeyT') {
      G.gun.torch = !G.gun.torch;
      G.audio.play('click', { g: 0.4 });
    }
    if (e.code === 'Space') {
      if (inp.crouch) inp.crouch = false;
      else inp.jump = true;
    }
    if (e.code === 'Escape' && free) G.pause();
    if (e.code === 'KeyP') {
      document.exitPointerLock?.();
      G.pause();
    }
  });
  addEventListener('keyup', (e) => {
    if (map[e.code]) inp[map[e.code]] = false;
  });
  const release = () => {
    for (const k in inp) if (!/crouch|adsT/.test(k)) inp[k] = false;
    mdown = false;
  };
  addEventListener('blur', () => {
    release();
    if (G.state === 'play' && !test) G.pause();
  });
  document.addEventListener('mousedown', (e) => {
    if (G.state !== 'play') return;
    e.preventDefault();
    if (e.button === 0) inp.fire = true;
    if (e.button === 2) mdown = true;
  });
  document.addEventListener('mouseup', (e) => {
    if (e.button === 0) inp.fire = false;
    if (e.button === 2) mdown = false;
  });
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('mousemove', (e) => {
    if (G.state !== 'play' || !(locked || free)) return;
    const x = clamp(e.movementX, -250, 250),
      y = clamp(e.movementY, -250, 250);
    G.player.look(x, y, 0.00185 * opt.sens * (1 - 0.42 * G.gun.ads));
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === view;
    if (locked) free = false;
    else if (G.state === 'play' && !free && !test) G.pause();
  });

  return {
    release,
    async lockPointer() {
      try {
        const p = view.requestPointerLock({ unadjustedMovement: true });
        if (p?.then) await p;
      } catch {
        try {
          const p = view.requestPointerLock();
          if (p?.then) await p;
        } catch {
          free = true; // play with an unlocked pointer
        }
      }
    },
    unlockPointer() {
      document.exitPointerLock?.();
      free = false;
    },
    update() {
      inp.ads = mdown || inp.adsT || !!inp.adsTest;
    },
  };
}
