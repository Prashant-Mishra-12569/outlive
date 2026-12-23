/**
 * The logo as a real object: two arches and a ball, standing on a floor.
 * The page draws this shape, and scripts/bake-light.mjs lights it.
 */
export type Vec = [number, number, number];

export interface Arch { radius: number; z: number; depth: number }
/** Half the thickness of an arch, the height of its legs, and how round its edges are. */
export const HALF = 0.5, LEG = 3.7, EDGE = 0.11;
export const ARCHES: Arch[] = [
  { radius: 3.35, z: -0.25, depth: 0.95 },
  { radius: 1.95, z: 0.35, depth: 0.95 },
];
export const BALL = 1.16;
/** The part of the floor that has light saved for it: x from, z from, width, depth. */
export const FLOOR = [-10, -9, 22, 20] as const;
/** The saved light: the floor first, then one dot for each corner of the arches. */
export const LIGHT = { width: 256, floor: 256 };
export const SUN: Vec = normal([-0.56, 0.72, 0.5]);

export function normal([x, y, z]: Vec): Vec {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

/** How far a point is from the nearest arch. Below zero is inside. */
export function distance(x: number, y: number, z: number): number {
  let near = Infinity;
  for (const a of ARCHES) {
    const ring = y > LEG ? Math.hypot(x, y - LEG) : Math.abs(x);
    const u = Math.abs(ring - a.radius) - HALF + EDGE;
    const w = Math.abs(z - a.z) - a.depth + EDGE;
    near = Math.min(near, Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0) - EDGE);
  }
  return near;
}

/** The outline of one leg, as if you cut through it: [across, deep, normal across, normal deep]. */
function outline(depth: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  const u = HALF - EDGE, w = depth - EDGE;
  const corners = [[u, w, 0], [-u, w, 1], [-u, -w, 2], [u, -w, 3]] as const;
  corners.forEach(([cu, cw, turn], i) => {
    for (let s = 0; s <= 4; s++) {
      const a = (turn + s / 4) * Math.PI / 2;
      out.push([cu + EDGE * Math.cos(a), cw + EDGE * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    const [nu, nw] = corners[(i + 1) % 4]!;
    const a = (turn + 1) * Math.PI / 2, parts = i % 2 ? 9 : 5;
    for (let s = 1; s < parts; s++) {
      const t = s / parts;
      out.push([cu + (nu - cu) * t + EDGE * Math.cos(a), cw + (nw - cw) * t + EDGE * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
  });
  return out;
}

/** Points, normals and triangles of both arches. */
export function mesh(): { points: Float32Array; normals: Float32Array; triangles: Uint16Array } {
  const points: number[] = [], normals: number[] = [], triangles: number[] = [];
  const LEGS = 26, BEND = 60;
  for (const arch of ARCHES) {
    // Along the arch: [middle x, middle y, outward x, outward y]. More points near the floor, where the shadow is.
    const path: [number, number, number, number][] = [];
    for (let i = 0; i < LEGS; i++) path.push([-arch.radius, LEG * (i / LEGS) ** 1.7, -1, 0]);
    for (let i = 0; i <= BEND; i++) {
      const a = Math.PI * (1 - i / BEND);
      path.push([arch.radius * Math.cos(a), LEG + arch.radius * Math.sin(a), Math.cos(a), Math.sin(a)]);
    }
    for (let i = LEGS - 1; i >= 0; i--) path.push([arch.radius, LEG * (i / LEGS) ** 1.7, 1, 0]);

    const ring = outline(arch.depth), n = ring.length, first = points.length / 3;
    path.forEach(([x, y, ox, oy], row) => {
      for (const [u, w, nu, nw] of ring) {
        points.push(x + ox * u, y + oy * u, arch.z + w);
        normals.push(ox * nu, oy * nu, nw);
      }
      if (row === 0) return;
      for (let k = 0; k < n; k++) {
        const a = first + (row - 1) * n + k, b = first + (row - 1) * n + (k + 1) % n;
        triangles.push(a, b, a + n, b, b + n, a + n);
      }
    });
  }
  return { points: new Float32Array(points), normals: new Float32Array(normals), triangles: new Uint16Array(triangles) };
}
