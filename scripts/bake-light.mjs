// Works out the soft light and shadows on the arches and the floor once, so phones do not have to.
// Run it again only when apps/web/src/scene/shape.ts changes: node scripts/bake-light.mjs
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { EDGE, FLOOR, LIGHT, SUN, distance, mesh, normal } from '../apps/web/src/scene/shape.ts';

const SKY_RAYS = 160, SUN_RAYS = 48, SUN_SIZE = 0.16;
const golden = Math.PI * (3 - Math.sqrt(5));

/** Two directions at right angles to n. */
function sides(n) {
  const a = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const t = normal([a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]]);
  return [t, [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]];
}
/** 'sky', 'arch' or 'floor': what a straight line meets first. */
function look(p, d) {
  let t = 0.03;
  for (let i = 0; i < 90; i++) {
    const x = p[0] + d[0] * t, y = p[1] + d[1] * t, z = p[2] + d[2] * t;
    if (y < 0 && d[1] < 0) return 'floor';
    if (t > 26 || y > 9 && d[1] > 0) return 'sky';
    const near = distance(x, Math.max(y, 0), z);
    if (near < 0.004) return 'arch';
    t += Math.max(near, 0.012);
  }
  return 'arch';
}
/** [light from everywhere, light from the sun], each from 0 to 1. */
function light(p, n, spin) {
  const from = [p[0] + n[0] * EDGE * 0.1, p[1] + n[1] * EDGE * 0.1, p[2] + n[2] * EDGE * 0.1];
  const [t, b] = sides(n);
  let sky = 0;
  for (let i = 0; i < SKY_RAYS; i++) {
    const s = (i + 0.5) / SKY_RAYS, r = Math.sqrt(s), up = Math.sqrt(1 - s), a = i * golden + spin;
    const d = [0, 1, 2].map((k) => t[k] * r * Math.cos(a) + b[k] * r * Math.sin(a) + n[k] * up);
    const met = look(from, d);
    // White plaster gives a good part of its light back.
    sky += met === 'sky' ? 1 : met === 'floor' ? 0.62 : 0.4;
  }
  const facing = n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2];
  let sun = 0;
  if (facing > -SUN_SIZE) {
    const [st, sb] = sides(SUN);
    for (let i = 0; i < SUN_RAYS; i++) {
      const r = SUN_SIZE * Math.sqrt((i + 0.5) / SUN_RAYS), a = i * golden + spin;
      const d = normal([0, 1, 2].map((k) => SUN[k] + st[k] * r * Math.cos(a) + sb[k] * r * Math.sin(a)));
      if (d[0] * n[0] + d[1] * n[1] + d[2] * n[2] > 0 && look(from, d) === 'sky') sun++;
    }
  }
  return [sky / SKY_RAYS, sun / SUN_RAYS];
}

const { points, normals } = mesh();
const corners = points.length / 3, W = LIGHT.width;
const height = LIGHT.floor + Math.ceil(corners / W);
const dots = Buffer.alloc(W * height * 3);
const put = (i, [sky, sun]) => { dots[i * 3] = Math.round(sky * 255); dots[i * 3 + 1] = Math.round(sun * 255); };

for (let j = 0; j < LIGHT.floor; j++) for (let i = 0; i < W; i++) {
  const x = FLOOR[0] + (i + 0.5) / W * FLOOR[2], z = FLOOR[1] + (j + 0.5) / LIGHT.floor * FLOOR[3];
  // Under the arches there is no light to see, so take the nearest dot outside.
  put(j * W + i, distance(x, 0, z) < 0 ? [0.3, 0] : light([x, 0, z], [0, 1, 0], 0));
}
for (let i = 0; i < corners; i++) {
  const at = (a) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  put(LIGHT.floor * W + i, light(at(points), at(normals), 0));
}

// A small PNG writer, so that this needs no package.
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(W); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
const rows = Buffer.alloc((W * 3 + 1) * height);
for (let y = 0; y < height; y++) for (let k = 0; k < W * 3; k++) {
  if (k === 0) rows[y * (W * 3 + 1)] = 1; // each dot is saved as the difference from the one before it
  rows[y * (W * 3 + 1) + 1 + k] = dots[y * W * 3 + k] - (k >= 3 ? dots[y * W * 3 + k - 3] : 0);
}
const file = new URL('../apps/web/src/scene/light.png', import.meta.url);
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
writeFileSync(file, png);
console.log(`Saved the light for ${corners} corners and the floor: ${(png.length / 1024).toFixed(1)} KB`);
