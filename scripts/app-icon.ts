/**
 * Draws every size of the app icon from the 3D planet: `npx tsx scripts/app-icon.ts`
 * A black rounded square, the logo's planet in the middle with its rings crossing at an angle, no text.
 */
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";

const BIG = 2048;
/** Share of the icon's width taken by the planet's radius. Small icons get a larger planet, so that they stay readable. */
const LARGE = 0.236, SMALL = 0.25;

async function main() {
  const entry = `import { createPlanet } from "./src/components/planet/scene"; const s = createPlanet(document.querySelector("canvas"), { sky: false });
    window.draw = (radius) => { s.frame({ width: ${BIG}, height: ${BIG}, x: ${BIG * 0.487}, y: ${BIG * 0.503}, radius: radius * ${BIG} }, 1); s.render(0.05, 0.05, 0, 46); };`;
  const js = await build({ stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: BIG, height: BIG } });
  await page.setContent(`<body style="margin:0;background:#000"><canvas style="display:block;width:100vw;height:100vh"></canvas>`);
  await page.addScriptTag({ content: js.outputFiles[0].text });
  const shot = async (radius: number, gain: number) => {
    await page.evaluate((r) => new Promise<void>((done) => requestAnimationFrame(() => { (window as unknown as { draw(r: number): void }).draw(r); requestAnimationFrame(() => done()); })), radius);
    // Black stays black: the faint haze around the planet is cut, and the light on it is lifted.
    const art = await sharp(await page.screenshot()).removeAlpha().linear([gain * 0.86, gain * 0.98, gain], [-10, -6, -10]).toBuffer();
    const bloom = await sharp(art).resize(512).linear(0.75, -40).blur(20).resize(BIG).toBuffer();
    // A sheen across the glass of the planet.
    const c = BIG * 0.487, r = radius * BIG;
    const light = Buffer.from(`<svg width="${BIG}" height="${BIG}" xmlns="http://www.w3.org/2000/svg"><defs>
      <radialGradient id="g" cx=".32" cy=".2" r=".62"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".6" stop-color="#f3dcff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <filter id="b"><feGaussianBlur stdDeviation="${r * 0.035}"/></filter></defs>
      <ellipse cx="${c - r * 0.34}" cy="${c - r * 0.47}" rx="${r * 0.42}" ry="${r * 0.25}" transform="rotate(-40 ${c - r * 0.34} ${c - r * 0.47})" fill="url(#g)" filter="url(#b)"/></svg>`);
    return sharp(art).composite([{ input: bloom, blend: "screen" }, { input: light, blend: "screen" }]).png().toBuffer();
  };
  const large = await shot(LARGE, 1.2), small = await shot(SMALL, 1.4);
  await browser.close();
  const corners = Buffer.from(`<svg width="${BIG}" height="${BIG}"><rect width="100%" height="100%" rx="${BIG * 0.225}" fill="#fff"/></svg>`);
  // A hairline of light along the edge keeps the black shape visible on a black screen.
  const edge = Buffer.from(`<svg width="${BIG}" height="${BIG}" xmlns="http://www.w3.org/2000/svg"><linearGradient id="e" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".4" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient><rect x="7" y="7" width="${BIG - 14}" height="${BIG - 14}" rx="${BIG * 0.2215}" fill="none" stroke="url(#e)" stroke-width="12"/></svg>`);
  const rounded = async (art: Buffer, size: number) => sharp(await sharp(art).ensureAlpha().composite([{ input: edge }, { input: corners, blend: "dest-in" }]).png().toBuffer()).resize(size, size, { kernel: "lanczos3" }).sharpen({ sigma: size < 100 ? 0.6 : 0.3 });
  for (const size of [192, 512, 1024]) await (await rounded(large, size)).png().toFile(`public/brand/icon-${size}.png`);
  await (await rounded(small, 96)).webp({ quality: 92 }).toFile("public/brand/icon-96.webp");
  await (await rounded(small, 64)).png().toFile("src/app/icon.png");
  // Phones cut the corners themselves, so these two fill the square.
  await sharp(large).resize(180, 180).png().toFile("src/app/apple-icon.png");
  await sharp(large).resize(512, 512).png().toFile("public/brand/icon-maskable.png");
}
void main();
