// Balance and volume: change numbers here to tune the game.
// Metres, seconds and radians. [a, b] is a random range.

export const PLAYER = {
  hp: 100,
  weakBelow: 50, // hp under which the player slows down
  weakSpeed: 0.88, // speed multiplier while weak
  regen: { delay: 6, rate: 6, upTo: 60 }, // seconds without a hit, hp per second, highest hp it restores
  speed: { sprint: 5, walk: 2.9, crouch: 1.5, aim: 1.7, aimCrouch: 1 },
  sprintTime: 9, // seconds until out of breath
  restTime: 5, // seconds to recover fully
  jump: 3.3, // take-off speed
  noise: { sprint: 10, walk: 4.5, crouch: 1.5 }, // how far enemies hear a footstep
};

export const GUN = {
  rpm: 800,
  magazine: 30,
  mags: 5, // spare magazines
  damage: { head: 260, body: 56, limb: 30 },
  spread: 0.0009,
  noise: 24, // how far enemies hear a shot
  recoil: {
    up: [0.0042, 0.0068], // how much a shot moves the aim
    side: [-0.0042, 0.0034],
    hip: 1.25, // multiplier when not aiming
    crouch: 0.8, // multiplier when crouching
    burst: { from: 0.8, perShot: 0.1, max: 1.35 }, // vertical recoil grows during a burst
  },
};

// share of damage left after passing through a material; others stop the bullet
export const PENETRATION = { wood: 0.55, card: 0.8, plaster: 0.6 };

export const ENEMY = {
  count: 7, // at most 9: ENEMY_SPAWNS in level.js and MAX in enemies/pose.js
  hp: 100,
  damage: 36,
  headshot: 1.7, // multiplier for a hit to the player's head
  hunters: 0.4, // share that comes looking for the player, the rest hold their place
  sight: { range: 34, angle: { idle: 1, alert: 1.25, combat: 1.7 } }, // angle to each side
  detection: 2.7, // how fast a seen player is noticed
  react: { spot: [0.65, 1.15], peek: [0.3, 0.6], hit: [0.25, 0.5] }, // delay before shooting
  speed: { patrol: 1.15, search: 1.7, run: 3.7, peek: 1.7, hide: 2.4, push: 2.1 },
  callRange: 13, // spotting the player alerts others this close
  deathRange: 9, // so does a death
  magazine: 30,
  reload: 2.8,
  shotInterval: 0.1,
  burstPause: [0.55, 1.25],
  maxShooters: 2, // how many fire at the same time
  spread: {
    start: 0.058, // when the player has just been seen
    settled: 0.016, // after aiming for a while
    settleRate: 0.42, // share of the way per second
    firstShots: 0.05, // extra for the first two shots
    moving: 0.008, // extra per m/s of the enemy
    target: 0.0032, // extra per m/s of the player
    suppressed: 0.02, // extra while under fire
  },
};

// multipliers for enemy aim error, reaction time and damage
export const DIFFICULTY = {
  easy: { aim: 1.6, react: 1.7, dmg: 0.7 },
  norm: { aim: 1, react: 1, dmg: 1 },
  hard: { aim: 0.65, react: 0.6, dmg: 1.35 },
};

// The limiter in audio.js squeezes loud sounds: doubling a shot adds less than 1 dB,
// and a quieter wind makes everything quiet a little louder.
export const VOLUME = {
  wind: 0.21,
  step: 0.45, // the player's footsteps, times one of the next three
  stepSprint: 1,
  stepWalk: 0.55,
  stepCrouch: 0.16,
  shot: 1.43,
  enemyShot: 1.9,
  enemyStep: 0.5, // standing still; faster is louder
  whiz: 1.5, // a bullet passing by
  impact: 0.75,
  impactMetal: 0.975, // sheet metal and barrels
};

export const IMAGE = {
  fog: 0.003, // haze in the air, per metre
  bloom: 0.04, // glow spreading from bright areas over the whole picture
  glow: 0.13, // halo around bright windows
  black: 0.1, // how grey the darkest areas are: 0 is pure black
  prism: 0.08, // colour fringes towards the edges
  blur: 0.006, // loss of focus towards the sides
  corner: 0.105, // how far the dark lens housing reaches into the corners, 0 is none
  sharpen: 0.25, // edge sharpening of a cheap camera
  grain: 0.6, // sensor noise
  color: 0.62, // saturation: 0 is black and white
  cool: 0.7, // cold blue-grey tint, white stays white
  shadow: 0.03, // how deep the shadows sink, 0 leaves them grey
  light: 1.12, // overall brightness, makes up for the deeper shadows
  dark: 0.8, // extra brightness in dark rooms
};
