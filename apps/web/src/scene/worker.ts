/**
 * The 3D object runs here, beside the page and not inside it.
 * Even if the graphics chip is slow to start, typing and scrolling never wait for it.
 */
import { REST, prepare, type Colours, type Drawing } from './draw';
import light from './light.png';
import { ROLL, ballAt } from './roll';

/** What the page tells us. */
export type Ask =
  | { do: 'start'; canvas: OffscreenCanvas; colours: Colours; width: number; height: number; dots: number }
  | { do: 'size'; width: number; height: number }
  | { do: 'roll' }
  | { do: 'aim'; yaw: number; pitch: number }
  | { do: 'see'; seen: boolean };
/** What we tell the page. no: this device keeps the still picture. */
export type Say = 'no' | 'ready' | 'out';

const page = self as unknown as { postMessage(say: Say): void; onmessage: (e: { data: Ask }) => void };

let drawing: Drawing | undefined, dots = 1, wide = 1, tall = 1;
let time = 0, rolling = false, seen = true, told = false;
let last = 0, asked = 0, slow = 0, frames = 0;
const want = { yaw: 0, pitch: 0 }, now = { yaw: 0, pitch: 0 };

const fit = () => drawing?.size(wide, tall, dots);
/** Nothing moves, nothing is drawn: a page that stands still costs no battery. */
const ask = () => { if (drawing && seen && !asked) asked = requestAnimationFrame(paint); };

function paint(at: number) {
  asked = 0;
  const step = Math.min(last ? (at - last) / 1000 : 1 / 60, 0.05);
  last = at;
  if (rolling) {
    // A slow phone gets fewer dots, once. After that it never changes, so the picture does not jump.
    if (++frames < 40 && step > 0.024 && ++slow === 10 && dots > 1) { dots = 1; fit(); }
    time = Math.min(time + step, ROLL);
    if (time > ROLL * 0.62 && !told) { told = true; page.postMessage('out'); }
    if (time === ROLL) rolling = false;
  }
  const k = 1 - Math.exp(-step * 7);
  now.yaw += (want.yaw - now.yaw) * k; now.pitch += (want.pitch - now.pitch) * k;
  // While the ball rolls, the camera walks a little to the front.
  const walk = (1 - time / ROLL) ** 3 * -0.16;
  drawing!.draw({ ...ballAt(time / ROLL), show: true, yaw: REST.yaw + now.yaw + walk, pitch: REST.pitch + now.pitch });
  if (rolling || Math.abs(want.yaw - now.yaw) + Math.abs(want.pitch - now.pitch) > 0.0006) ask(); else last = 0;
}

async function start(a: Extract<Ask, { do: 'start' }>) {
  wide = a.width; tall = a.height; dots = a.dots;
  a.canvas.addEventListener('webglcontextlost', () => { drawing = undefined; page.postMessage('no'); });
  drawing = await prepare(a.canvas, light, a.colours).catch(() => undefined);
  if (!drawing) { page.postMessage('no'); return; }
  fit();
  paint(performance.now());
  // The first drawing is on the screen now, so the page can put away the still picture.
  requestAnimationFrame(() => page.postMessage('ready'));
}

page.onmessage = ({ data }) => {
  if (data.do === 'start') void start(data);
  if (data.do === 'size') { wide = data.width; tall = data.height; if (drawing) { fit(); if (!asked) paint(performance.now()); } }
  if (data.do === 'roll') { time = 0; last = 0; rolling = true; told = false; ask(); }
  if (data.do === 'aim') { want.yaw = data.yaw; want.pitch = data.pitch; ask(); }
  if (data.do === 'see') { seen = data.seen; last = 0; if (seen) ask(); }
};
