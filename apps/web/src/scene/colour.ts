import type { Vec } from './shape';

/** Reads a colour like #00784a. */
export const colour = (hex: string): Vec => [1, 3, 5].map((i) => {
  const v = parseInt(hex.trim().slice(i, i + 2), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}) as Vec;
