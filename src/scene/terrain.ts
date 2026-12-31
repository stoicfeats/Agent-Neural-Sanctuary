export const POND_CENTER_X = 2.0;
export const POND_CENTER_Z = 9.0;
export const POND_RADIUS_X = 4.6;
export const POND_RADIUS_Z = 2.75;
export const POND_WATER_Y = -0.18;

export const SHRINE_CENTER_X = 0;
export const SHRINE_CENTER_Z = -2.0;
export const SHRINE_TOP_Y = 1.65;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes normalized pond ellipse distance (< 1 means inside pond basin).
 */
export function pondNormalizedDist(x: number, z: number): number {
  const dx = (x - POND_CENTER_X) / POND_RADIUS_X;
  const dz = (z - POND_CENTER_Z) / POND_RADIUS_Z;
  // Subtle organic curve so the pond feels hand-dug rather than geometric
  const wobble =
    Math.sin(Math.atan2(dz, dx) * 3.0 + 0.6) * 0.08 +
    Math.cos(Math.atan2(dz, dx) * 2.0 - 0.3) * 0.05;
  return Math.hypot(dx, dz) + wobble;
}

export function isInPond(x: number, z: number): boolean {
  return pondNormalizedDist(x, z) < 0.96;
}

/**
 * Single source of truth for ground elevation across the entire diorama
 * and surrounding valley hills so every building, lantern, tree, and avatar
 * sits flush on the ground with zero floating or clipping.
 */
export function groundHeightAt(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Subtle organic town micro-undulation
  let h =
    Math.sin(x * 0.08 + 0.4) * Math.cos(z * 0.08 - 0.2) * 0.14 +
    Math.sin((x + z) * 0.14) * 0.05;

  // Keep central town plaza mostly flat for clean paths and architecture
  const townFlat = 1 - smoothstep(10.5, 17.5, distFromCenter);
  h *= 1 - townFlat * 0.72;

  // Elevated central shrine mound at (0, -2)
  const shrineDist = Math.hypot(x - SHRINE_CENTER_X, z - SHRINE_CENTER_Z);
  const shrinePlateau = 1 - smoothstep(4.2, 6.9, shrineDist);
  h = h * (1 - shrinePlateau) + SHRINE_TOP_Y * shrinePlateau;

  // Gentle slope upward along the far northern ridge (behind shrine)
  const northRidge = smoothstep(-10, -34, z) * 4.8;
  h += northRidge * (0.6 + 0.4 * Math.cos(x * 0.055));

  // Surrounding distant valley hills so the horizon never ends in a void slab
  const outerBowl = smoothstep(20, 62, distFromCenter);
  const ridgeMod =
    0.72 +
    0.28 * Math.sin(Math.atan2(z, x) * 5.0 + 1.1) +
    0.16 * Math.cos(Math.atan2(z, x) * 3.0 - 0.5);
  h += outerBowl * 12.5 * ridgeMod;

  // Carve serene koi pond basin in south-east square
  const pDist = pondNormalizedDist(x, z);
  if (pDist < 1.25) {
    const carve = 1 - smoothstep(0.55, 1.22, pDist);
    h = h * (1 - carve) + -0.95 * carve;
  }

  return h;
}
