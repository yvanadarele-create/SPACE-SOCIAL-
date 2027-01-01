import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type Page } from "@playwright/test";
import { Client } from "pg";

export const PASSWORD = "correct horse battery";
export async function sql<T = Record<string, string>>(query: string, values: unknown[] = []): Promise<T[]> {
  const c = new Client(process.env.E2E_DATABASE_URL);
  await c.connect();
  try { return (await c.query(query, values)).rows as T[]; } finally { await c.end(); }
}
/** Every person gets a browser of their own, from an address of their own. Errors on the page fail the test. */
export async function visitor(browser: Browser, options = {}) {
  const ip = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  const context = await browser.newContext({ ...options, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const page = await context.newPage();
  page.on("pageerror", (e) => { throw e; });
  return page;
}
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
export async function signUp(page: Page, name: string, as: "Find guidance" | "Share my expertise") {
  const email = `${name.toLowerCase().replace(/\W+/g, "-")}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
  await page.goto("/sign-up");
  await page.getByLabel(as).check();
  await page.getByLabel("Name shown to others").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("I am 18 or older.").check();
  await page.getByLabel(/I accept the/).check();
  await button(page, "Create account").click();
  await page.waitForURL((u) => !u.pathname.includes("sign-up"));
  return email;
}
/** Checks accessibility (WCAG 2.2 A and AA rules that software can test) and that nothing runs off the side. */
export async function healthy(page: Page) {
  await page.waitForLoadState("networkidle");
  // SHOTS=folder keeps a picture of every page that is checked.
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${page.viewportSize()!.width}${new URL(page.url()).pathname.replace(/[0-9a-f-]{36}/, "id").replaceAll("/", "_")}.png`, fullPage: true });
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${new URL(page.url()).pathname} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(" | ")}`)).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0);
}
