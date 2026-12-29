// Game states: menu, play, pause, end
import { opt } from './settings.js';
import { showResult } from './ui.js';

export function setupStates(G, input, test) {
  const show = (s) => {
    G.state = s;
    document.body.dataset.s = s;
  };
  // explore: walk around the map without enemies; a restart keeps the mode
  G.begin = async (fresh, explore = G.explore) => {
    G.explore = explore;
    G.audio.start();
    G.audio.setVol(opt.vol);
    if (fresh) G.restart();
    show('play');
    input.release();
    if (!test) await input.lockPointer();
  };
  G.pause = () => {
    if (G.state !== 'play') return;
    show('pause');
    input.release();
    G.audio.c?.suspend();
  };
  G.restart = () => {
    G.fx.reset();
    G.player.reset();
    G.gun.reset();
    G.squad.reset();
    Object.assign(G, { shotsFired: 0, hits: 0, time: 0, over: 0 });
    G.inp.crouch = G.inp.adsT = false;
    G.post.first = true;
  };
  G.toMenu = () => {
    G.explore = false;
    G.restart();
    show('menu');
  };
  // the result appears after a delay, see G.step
  G.onDeath = () => {
    G.over = 3.2;
    G.win = false;
  };
  G.onClear = () => {
    G.over = 2.6;
    G.win = true;
  };
  G.finish = () => {
    showResult(G);
    show('end');
    input.unlockPointer();
  };
  show('menu');
}
