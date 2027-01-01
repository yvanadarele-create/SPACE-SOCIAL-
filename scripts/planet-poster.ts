/**
 * Redraws public/brand/planet.webp, the still picture shown before the 3D planet loads.
 * Run after changing src/components/planet: `npx tsx scripts/planet-poster.ts`
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";

const SIZE = 1200; // 2.4 times the planet's own width, to match the picture's size in planet.tsx
async function main() {
  const entry = `import { createPlanet } from "./src/components/planet/scene"; const s = createPlanet(document.querySelector("canvas")); s.frame({ width: ${SIZE}, height: ${SIZE}, x: ${SIZE / 2}, y: ${SIZE / 2}, radius: ${SIZE / 4.8} }, 1); requestAnimationFrame(() => { s.render(0, 0, 0, 40); });`;
  const js = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  await page.setContent(`<body style="margin:0;background:#000"><canvas style="display:block;width:100vw;height:100vh"></canvas>`);
  await page.addScriptTag({ content: js.outputFiles[0].text });
  await page.waitForTimeout(500);
  // Fades to black at the edges, so the picture has no visible border.
  const fade = Buffer.from(`<svg width="${SIZE}" height="${SIZE}"><radialGradient id="g"><stop offset=".86" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
  await sharp(await page.screenshot()).composite([{ input: fade, blend: "multiply" }]).webp({ quality: 80 }).toFile("public/brand/planet.webp");
  await browser.close();
}
void main();
