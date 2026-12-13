// Draws the Home Screen icons: Captain Quack in front of a fan of cards on green felt.
// Renders HTML in headless Chrome (macOS path), so no image libraries are needed.
//   node tools/render-icons.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = resolve(import.meta.dirname, '..');
const face = `file://${join(root, 'public/faces/captain_happy.png')}`;
const tmp = join(root, 'tools/.icons');
mkdirSync(tmp, { recursive: true });

function html(size, { maskable = false, round = false } = {}) {
  // Maskable icons get cropped to a circle-ish safe zone: keep the art within the middle 76%.
  const s = maskable ? 0.76 : 1;
  const card = (color, rot, dx, label) => `
    <div style="position:absolute;left:${50 + dx}%;top:${44}%;width:${28 * s}%;height:${40 * s}%;
      transform:translate(-50%,-50%) rotate(${rot}deg);transform-origin:50% 90%;background:${color};
      border:${size * 0.018}px solid #fff;border-radius:${size * 0.04}px;box-shadow:0 ${size * 0.01}px ${size * 0.03}px rgba(0,0,0,.35);">
      <div style="position:absolute;top:4%;left:9%;font:900 ${size * 0.09 * s}px ui-rounded,system-ui;color:#fff;">${label}</div>
    </div>`;
  return `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:transparent">
  <div style="position:relative;width:${size}px;height:${size}px;border-radius:${round ? size * 0.22 : 0}px;overflow:hidden;
    background:radial-gradient(ellipse at 50% 40%,#36a97a,#17573f 80%);">
    ${card('#e2453c', -24, -14 * s, '+2')}
    ${card('#2f7de1', 24, 14 * s, '7')}
    ${card('#f2c200', 0, 0, '')}
    <img src="${face}" style="position:absolute;left:50%;top:${maskable ? 60 : 63}%;width:${56 * s}%;transform:translate(-50%,-50%);
      border-radius:50%;background:#fff;border:${size * 0.025}px solid #ffd54a;box-shadow:0 ${size * 0.015}px ${size * 0.04}px rgba(0,0,0,.4)">
  </div></body></html>`;
}

const jobs = [
  ['icon-512.png', 512, {}],
  ['icon-192.png', 192, {}],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, {}],
  ['favicon.png', 64, { round: true }],
];

mkdirSync(join(root, 'public/icons'), { recursive: true });
for (const [name, size, opts] of jobs) {
  const file = join(tmp, `${name}.html`);
  writeFileSync(file, html(size, opts));
  execFileSync(CHROME, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--default-background-color=00000000',
    `--window-size=${size},${size}`,
    `--screenshot=${join(root, 'public/icons', name)}`,
    `file://${file}`,
  ], { stdio: 'ignore' });
  console.log('wrote', name);
}
