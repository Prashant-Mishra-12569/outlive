/** Where the ball is while it rolls out of the arch, and how far it has turned. */
import { ARCHES, BALL, type Vec } from './shape';

/** Seconds from the first move to standing still. */
export const ROLL = 1.9;
const LAST = 4.55;
const door = ARCHES[1]!.z + ARCHES[1]!.depth;
/** Four points of one soft curve: from behind the arch, straight through the door, then to the right. */
const CURVE = [[0, -3.6], [-0.1, door + 1.6], [1.2, door + 2.9], [LAST, 3.35]] as const;
const STEPS = 120;

const at = (t: number) => [0, 1].map((k) => {
  const s = 1 - t;
  return s * s * s * CURVE[0][k]! + 3 * s * s * t * CURVE[1][k]! + 3 * s * t * t * CURVE[2][k]! + t * t * t * CURVE[3][k]!;
}) as [number, number];

/** The curve cut into short pieces, with the way so far and the turn of the ball at each. */
const pieces = (() => {
  const out: { x: number; z: number; way: number; turn: Float32Array }[] = [];
  let turn: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1], way = 0, last = at(0);
  for (let i = 0; i <= STEPS; i++) {
    const now = at(i / STEPS), dx = now[0] - last[0], dz = now[1] - last[1], far = Math.hypot(dx, dz);
    if (far > 0) turn = times(spin([dz / far, 0, -dx / far], far / BALL), turn);
    way += far; last = now;
    out.push({ x: now[0], z: now[1], way, turn: new Float32Array(turn) });
  }
  // Start the ball so that it stops with its two lines toward the person.
  const [a, b, c, d, e, f, g, h, i] = turn as [number, number, number, number, number, number, number, number, number];
  const stop = times(spin([0, 0, 1], -0.35), spin([0, 1, 0], 0.62)), back = times([a, d, g, b, e, h, c, f, i], stop);
  for (const piece of out) piece.turn = new Float32Array(times([...piece.turn], back));
  return out;
})();

/** A turn around an axis, saved by columns like WebGL wants. */
function spin([x, y, z]: Vec, a: number): number[] {
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c;
  return [x * x * k + c, y * x * k + z * s, z * x * k - y * s, x * y * k - z * s, y * y * k + c, z * y * k + x * s, x * z * k + y * s, y * z * k - x * s, z * z * k + c];
}
function times(a: number[], b: number[]): number[] {
  return [0, 1, 2].flatMap((col) => [0, 1, 2].map((row) => a[row]! * b[col * 3]! + a[3 + row]! * b[col * 3 + 1]! + a[6 + row]! * b[col * 3 + 2]!));
}

/** A short push, then the ball slows down by itself like a real one. Both parts meet at the same speed. */
const PUSH = 0.16, SOFT = 2.6, SPLIT = SOFT * PUSH / (2 * (1 - PUSH) + SOFT * PUSH);
const slow = (t: number) => t < PUSH ? SPLIT * (t / PUSH) ** 2 : 1 - (1 - SPLIT) * ((1 - t) / (1 - PUSH)) ** SOFT;

/** t goes from 0 (behind the arch) to 1 (outside, standing still). */
export function ballAt(t: number): { ball: Vec; turn: Float32Array } {
  const want = slow(Math.min(Math.max(t, 0), 1)) * pieces[STEPS]!.way;
  let i = 1;
  while (i < STEPS && pieces[i]!.way < want) i++;
  const a = pieces[i - 1]!, b = pieces[i]!, k = Math.min(Math.max((want - a.way) / (b.way - a.way), 0), 1);
  const turn = new Float32Array(9);
  for (let j = 0; j < 9; j++) turn[j] = a.turn[j]! + (b.turn[j]! - a.turn[j]!) * k;
  return { ball: [a.x + (b.x - a.x) * k, BALL, a.z + (b.z - a.z) * k], turn };
}
