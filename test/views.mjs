// Places to look at, shared by shots.mjs and gpu.mjs: [x, z, yaw, pitch]
export const VIEWS = {
  hall: [-17.6, 12.2, -1.22, 0], // the whole west hall
  east: [-1, 7, -1.57, 0],
  forklift: [10, 8, -1, -0.35],
  cab: [12, 2.4, -1.6, -0.45], // the forklift, close up
  doorway: [1, 7.3, 1.4, -0.4], // floor between the halls
  floor: [-9.5, 3, -1.57, -0.9], // straight down at the concrete
  crates: [2.2, 7.4, -2.3, -0.1],
  label: [1.5, 9.7, -1.57, -0.3], // a crate with a shipping label
  barrels: [17.3, 11, -2.2, -0.8],
  racks: [3.5, -4, 0.1, 0],
  cartons: [3.5, -9.6, 1.4, 0.05], // cardboard boxes on the racks
  carton: [2.75, -9.2, 1.5, -0.35], // the same, close up
  lids: [15.5, -11.9, -0.1, -0.75], // a box on the office floor from above
  container: [-17, -9, -0.6, -0.3],
  wall: [-10, 4, -1.57, 0.1],
  graffiti: [-9.5, 2.5, -1.57, 0],
  papers: [12.6, -4, 0, 0],
  office: [12, -6.5, -1.2, 0],
  pentagram: [12.6, -7.4, 0, -0.45],
  windows: [8, 8, 3.14, 0.15],
  gate: [-17, 0, 1.57, 0.1],
  column: [-13.8, -3.9, 0.8, -0.1],
  door: [-17, 13.2, 2.95, -0.35],
  cabinet: [6.25, 12.8, 3.14, 0],
  pipes: [-10, 10.5, 3.14, 0.25],
  roof: [-12, 6, -0.6, 0.75],
};

// Runs in the page: put the player there and let the camera settle
export const goTo = ([x, z, yaw, pitch]) => {
  const { G } = window;
  G.player.pos.set(x, 0, z);
  G.player.vel.set(0, 0, 0);
  Object.assign(G.player, { aimYaw: yaw, camYaw: yaw, aimPitch: pitch, camPitch: pitch });
  for (let i = 0; i < 20; i++) G.step(1 / 60);
  G.draw(5);
  G.draw(5);
};
