// Block definitions for Xyphos-7.
// glow: rendered full-bright (bioluminescent). trans: translucent. solid: has collision.

export const BLOCKS = {
  0:  { name: 'Air',            solid: false },
  1:  { name: 'Alien Soil',     color: [0.40, 0.27, 0.46], solid: true },
  2:  { name: 'Violet Stone',   color: [0.30, 0.25, 0.44], solid: true },
  3:  { name: 'Glowcrystal',    color: [0.35, 1.00, 0.95], solid: true, glow: true },
  4:  { name: 'Fungal Wood',    color: [0.58, 0.42, 0.68], solid: true },
  5:  { name: 'Mushroom Cap',   color: [0.95, 0.32, 0.75], solid: true, glow: true },
  6:  { name: 'Acid',           color: [0.50, 1.00, 0.25], solid: false, trans: true, damage: true },
  7:  { name: 'Anti-Grav Ore',  color: [0.72, 0.55, 1.00], solid: true, glow: true },
  8:  { name: 'Xenite Ore',     color: [1.00, 0.72, 0.25], solid: true },
  9:  { name: 'Bio-Moss',       color: [0.16, 0.72, 0.55], solid: true },
  10: { name: 'Obsidian',       color: [0.13, 0.11, 0.20], solid: true },
  11: { name: 'Alien Glass',    color: [0.60, 0.85, 1.00], solid: true, trans: true },
  12: { name: 'Ice-9',          color: [0.75, 0.90, 1.00], solid: true },
  13: { name: 'Atmo-Generator', color: [0.90, 1.00, 1.00], solid: true, glow: true },
  14: { name: 'Water',          color: [0.25, 0.50, 0.95], solid: false, trans: true, liquid: true },
  15: { name: 'Lumen Lamp',     color: [1.00, 0.97, 0.80], solid: true, glow: true },
  16: { name: 'Door (closed)',  color: [0.70, 0.45, 0.22], solid: true },
  17: { name: 'Door (open)',    color: [0.70, 0.45, 0.22], solid: false, trans: true },
  18: { name: 'Hull Plate',     color: [0.90, 0.92, 0.95], solid: true },
  19: { name: 'Hull Panel',     color: [0.52, 0.55, 0.62], solid: true },
  20: { name: 'Console',        color: [0.12, 0.55, 0.60], solid: true, glow: true },
};
BLOCKS[6].liquid = true; // acid is swimmable too (but it hurts)

// Blocks available in the hotbar (creative-style building)
export const HOTBAR = [1, 2, 3, 4, 5, 9, 10, 11, 13];

export const ATMO_ID = 13;
export const ACID_ID = 6;
