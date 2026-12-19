// Builds the add-on store and README images (1280 × 800) from the e2e popup screenshots.
// Run `python3 -I e2e/shots.py ...` first (see its docstring); then `pnpm listing:images`.
// Each image: a dithered blue-to-navy background, the caption on the left, the popup on the right.
/* oxlint-disable no-await-in-loop -- one browser tab renders the images one after another */
import { existsSync } from 'node:fs';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { firefox } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = join(root, '.output', 'shots');
const outDir = join(root, 'docs', 'images');
const url = (path) => pathToFileURL(join(root, path)).href;

const images = [
  [
    '01-list',
    'Your aliases for this site, first.',
    'Open the popup on any site: that site’s Masked Email addresses come first, everything else below.',
  ],
  [
    '02-row-expanded',
    'Everything about an alias, one click away.',
    'Expand a row for its details. Copy the address, switch it off, edit the note or delete it.',
  ],
  [
    '04-create-text',
    'A new alias in one click.',
    'Create names it after the site and copies it, ready to paste. Add a prefix or a note if you like.',
  ],
  [
    '11-undo-bar',
    'Deleted by mistake? Undo.',
    'A quiet alias goes at once, with six seconds to undo. One that has received mail asks first.',
  ],
  [
    '08-failure-strip',
    'Nothing fails silently.',
    'If Fastmail refuses a change, the row says so, and Retry sends it again.',
  ],
  [
    '06-settings-connected',
    'Your token stays in your browser.',
    'It is sent only to Fastmail. No analytics, no other servers.',
  ],
];

// Ordered (Bayer 8 × 8) dithering on a 160 × 100 canvas, scaled up eightfold without smoothing.
// The gradient stays in its lightest band behind the caption and darkens towards the bottom right.
const background = `
const c = document.getElementById('bg'), x = c.getContext('2d'), W = 160, H = 100;
const pal = [[42,86,218],[36,80,211],[27,60,168],[20,43,122],[14,29,82],[9,18,51]];
const B = [[0,32,8,40,2,34,10,42],[48,16,56,24,50,18,58,26],[12,44,4,36,14,46,6,38],[60,28,52,20,62,30,54,22],
  [3,35,11,43,1,33,9,41],[51,19,59,27,49,17,57,25],[15,47,7,39,13,45,5,37],[63,31,55,23,61,29,53,21]];
const img = x.createImageData(W, H);
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const u = i / W, v = j / H;
  let t = Math.pow(u, 1.8) * 0.75 + v * 0.35 + (u > 0.5 ? 0.1 * (u - 0.5) : 0);
  t = Math.min(0.999, Math.max(0, t)) * (pal.length - 1);
  const k = Math.floor(t), col = pal[t - k > (B[j % 8][i % 8] + 0.5) / 64 ? k + 1 : k], o = (j * W + i) * 4;
  img.data.set([...col, 255], o);
}
x.putImageData(img, 0, 0);`;

const page = (shot, headline, line) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face { font-family: Inter; src: url(${url('src/ui/fonts/inter-latin-wght.woff2')}) format('woff2'); font-weight: 100 900; }
html, body { margin: 0; width: 1280px; height: 800px; overflow: hidden; font-family: Inter, sans-serif; }
#bg { position: absolute; inset: 0; width: 1280px; height: 800px; image-rendering: pixelated; }
.col { position: absolute; left: 96px; top: 100px; width: 540px; height: 600px; display: flex; flex-direction: column; justify-content: center; color: #fff; }
.brand { display: flex; align-items: center; gap: 12px; margin-bottom: 40px; font-size: 18px; font-weight: 600; }
.mark { display: block; width: 30px; height: 24px; }
h1 { margin: 0 0 18px; font-size: 54px; line-height: 1.08; font-weight: 750; letter-spacing: -0.02em; text-wrap: balance; }
p { margin: 0; font-size: 22px; line-height: 1.45; color: rgb(255 255 255 / 0.85); text-wrap: balance; }
.shot { position: absolute; right: 120px; top: 100px; width: 440px; height: 600px; outline: 2px solid #091233; box-shadow: 10px 10px 0 #091233; }
</style></head><body>
<canvas id="bg" width="160" height="100"></canvas>
<div class="col"><div class="brand"><svg class="mark" viewBox="6 8 20 16" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 11.5A2.5 2.5 0 0 1 9.5 9h13a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 7 20.5z"/><path d="m8 11 8 6 8-6"/></svg>Masked Email for Fastmail</div><h1>${headline}</h1><p>${line}</p></div>
<img class="shot" src="${pathToFileURL(join(shotsDir, `${shot}.png`)).href}" alt="">
<script>${background}</script></body></html>`;

const missing = images.map(([shot]) => join(shotsDir, `${shot}.png`)).filter((p) => !existsSync(p));
if (missing.length > 0) {
  process.stderr.write(
    `Missing popup screenshots; run e2e/shots.py first:\n${missing.join('\n')}\n`,
  );
  process.exit(1);
}

await mkdir(outDir, { recursive: true });
const tmp = join(root, '.output', 'listing-page.html');
const browser = await firefox.launch();
try {
  const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const [n, [shot, headline, line]] of images.entries()) {
    await writeFile(tmp, page(shot, headline, line));
    await tab.goto(pathToFileURL(tmp).href);
    await tab.evaluate(() => document.fonts.ready);
    await tab.waitForFunction(() =>
      [...document.images].every((i) => i.complete && i.naturalWidth > 0),
    );
    const out = join(outDir, `listing-${n + 1}.png`);
    await tab.screenshot({ path: out });
    process.stdout.write(`${out}\n`);
  }
} finally {
  await browser.close();
  await rm(tmp, { force: true });
}
