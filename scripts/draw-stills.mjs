// Takes the still pictures of the arch from the same 3D object, for devices that cannot draw it
// and for people who asked for less movement. Run it again when the object changes: node scripts/draw-stills.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const scene = fileURLToPath(new URL('../apps/web/src/scene/', import.meta.url));
const token = (name) => readFileSync(new URL('../design/tokens.css', import.meta.url), 'utf8').match(new RegExp(`--${name}: (#[0-9a-f]{6})`))[1];
const { outputFiles } = await build({
  stdin: {
    resolveDir: scene, loader: 'ts',
    contents: `import { REST, SHAPE, prepare } from './draw'; import { colour } from './colour'; import { ballAt } from './roll'; import light from './light.png';
      window.still = async (t, show, c, wide) => {
        const canvas = document.createElement('canvas');
        const drawing = await prepare(canvas, light, { page: colour(c[0]), ink: colour(c[1]), ball: colour(c[2]) }, true);
        drawing.size(wide, wide / SHAPE, 1); drawing.draw({ ...ballAt(t), show, ...REST });
        return canvas.toDataURL('image/webp', 0.8).split(',')[1];
      };`,
  },
  bundle: true, write: false, loader: { '.png': 'dataurl' },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  // The small ones are for phones.
  for (const [name, t, show, wide] of [
    ['inside', 0, true, 960], ['outside', 1, true, 960], ['inside-small', 0, true, 600], ['outside-small', 1, true, 600], ['alone-small', 0, false, 600],
  ]) {
    const data = Buffer.from(await page.evaluate((all) => window.still(...all), [t, show, ['mist', 'ink', 'exit'].map(token), wide]), 'base64');
    writeFileSync(`${scene}${name}.webp`, data);
    console.log(`${name}.webp ${(data.length / 1024).toFixed(1)} KB`);
  }
} finally { await browser.close(); }
