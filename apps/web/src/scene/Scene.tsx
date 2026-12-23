import { useEffect, useRef, useState } from 'react';
import { colour } from './colour';
import insideSmall from './inside-small.webp';
import inside from './inside.webp';
import outsideSmall from './outside-small.webp';
import outside from './outside.webp';
import type { Ask, Say } from './worker';

/** before: the ball is behind the arch. rolling: it is on its way. after: it stands outside. */
export type Moment = 'before' | 'rolling' | 'after';

const INSIDE = `${insideSmall} 600w, ${inside} 960w`, OUTSIDE = `${outsideSmall} 600w, ${outside} 960w`;

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;
/** The page does not wait longer than this for the moving picture. */
const PATIENCE = 3500;

/**
 * The arch and the ball. It starts as a still picture, and the 3D object takes its place when the page is ready.
 * If the device is weak, or the person asked for less movement, the still picture simply stays.
 */
export function Scene({ onMoment, again }: { onMoment: (m: Moment) => void; /** Change this number to roll the ball again. */ again: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const again3D = useRef<() => void>(undefined);
  const [live, setLive] = useState(false);
  const [still, setStill] = useState(() => (calm() ? OUTSIDE : INSIDE));

  useEffect(() => {
    const area = box.current!, surface = canvas.current!;
    let worker: Worker | undefined, late: ReturnType<typeof setTimeout>, over = false;
    const stop = new AbortController();
    const stayStill = () => { if (over) return; worker?.terminate(); worker = undefined; setLive(false); setStill(OUTSIDE); onMoment('after'); };
    if (calm() || !('transferControlToOffscreen' in surface)) { stayStill(); return; }

    const start = () => {
      if (over) return;
      const css = getComputedStyle(document.documentElement), token = (name: string) => colour(css.getPropertyValue(name));
      const size = () => ({ width: area.clientWidth, height: area.clientHeight });
      const made = worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const tell = (ask: Ask, move: Transferable[] = []) => made.postMessage(ask, move);
      late = setTimeout(stayStill, PATIENCE);

      const sizes = new ResizeObserver(() => tell({ do: 'size', ...size() }));
      let begun = false;
      const roll = () => { begun = true; onMoment('rolling'); tell({ do: 'roll' }); };
      const sight = new IntersectionObserver(([entry]) => {
        tell({ do: 'see', seen: entry!.isIntersecting });
        if (entry!.isIntersecting && !begun) roll();
      }, { threshold: 0.2 });
      stop.signal.addEventListener('abort', () => { sizes.disconnect(); sight.disconnect(); });

      made.onerror = stayStill;
      made.onmessage = ({ data }: { data: Say }) => {
        if (over) return;
        clearTimeout(late);
        if (data === 'no') stayStill();
        if (data === 'out') onMoment('after');
        if (data === 'ready') { setLive(true); again3D.current = roll; sizes.observe(area); sight.observe(area); }
      };
      const offscreen = surface.transferControlToOffscreen();
      tell({ do: 'start', canvas: offscreen, dots: Math.min(devicePixelRatio, 2), ...size(), colours: { page: token('--mist'), ink: token('--ink'), ball: token('--exit') } }, [offscreen]);

      const near = (v: number) => Math.max(-1, Math.min(1, v));
      const aim = (e: PointerEvent) => {
        const r = area.getBoundingClientRect();
        tell({ do: 'aim', yaw: near((e.clientX - r.left - r.width / 2) / innerWidth) * -0.55, pitch: near((e.clientY - r.top - r.height / 2) / innerHeight) * 0.13 });
      };
      const rest = () => tell({ do: 'aim', yaw: 0, pitch: 0 });
      const section = area.closest('section') ?? area, listen = { passive: true, signal: stop.signal };
      // A mouse turns the object from anywhere in the section. A finger turns it by moving on the picture.
      section.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') aim(e); }, listen);
      section.addEventListener('pointerleave', rest, listen);
      area.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') aim(e); }, listen);
      for (const end of ['pointerup', 'pointercancel'] as const) area.addEventListener(end, rest, listen);
    };
    // First the words and buttons, then the moving picture.
    if (document.readyState === 'complete') start(); else addEventListener('load', start, { once: true, signal: stop.signal });
    return () => { over = true; clearTimeout(late); stop.abort(); worker?.terminate(); };
  }, []);

  useEffect(() => { if (again) again3D.current?.(); }, [again]);

  return (
    <div ref={box} className="scene">
      <img srcSet={still} sizes="(min-width: 900px) 50vw, (min-width: 600px) 520px, 100vw" alt="" width="960" height="800" fetchPriority="high" hidden={live} />
      <canvas ref={canvas} aria-hidden="true" className={live ? 'live' : ''} />
    </div>
  );
}
