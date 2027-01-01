import { expect, test } from "@playwright/test";

test("the homepage planet turns with the visitor and returns to the logo's position", async ({ page, isMobile }) => {
  test.slow();
  const problems: string[] = []; page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/");
  const canvas = page.locator("canvas[data-live=true]"); await expect(canvas).toBeAttached({ timeout: 30_000 });
  const yaw = async () => Number(await canvas.getAttribute("data-yaw"));
  const box = (await page.locator(".planet-stage").boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (isMobile) {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + i * 10, y }] });
    await expect.poll(yaw).toBeGreaterThan(0.2);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(x + 200, y + 100, { steps: 4 }); await expect.poll(yaw).toBeGreaterThan(0.1);
    await page.mouse.down(); await page.mouse.move(x - 250, y, { steps: 6 }); await expect.poll(yaw).toBeLessThan(-0.3); await page.mouse.up();
  }
  await expect.poll(async () => Math.abs(await yaw()), { timeout: 40_000 }).toBeLessThan(0.02);
  const pause = page.getByRole("button", { name: "Pause the animation" });
  if (await pause.isVisible()) { await pause.click(); await expect(page.getByRole("button", { name: "Play the animation" })).toBeVisible(); }
  expect(problems).toEqual([]);
});

test("a still planet stays when 3D is not available", async ({ page }) => {
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto("/"); await page.waitForTimeout(3000);
  await expect(page.locator(".planet-stage img")).toBeVisible(); await expect(page.locator("canvas[data-live=true]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Pause the animation" })).toHaveCount(0);
});
