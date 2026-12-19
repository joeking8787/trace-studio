// Renders public/favicon.svg to the PNG icons iOS and Android need.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // uses the pre-installed Playwright
import { readFileSync } from 'node:fs';
const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, bleed] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180, true]]) {
  await page.setViewportSize({ width: size, height: size });
  // iOS rounds the corners itself, so its icon is a full square.
  const body = bleed ? svg.replace('rx="112" ', '') : svg;
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${body.replace('<svg ', `<svg width="${size}" height="${size}" `)}`);
  await page.screenshot({ path: new URL(`../public/${name}`, import.meta.url).pathname, omitBackground: true });
}
await browser.close();
