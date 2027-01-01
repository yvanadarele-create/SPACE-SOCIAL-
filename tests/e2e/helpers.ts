import { execSync } from "node:child_process";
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
  // A confirmation that is still fading in has low contrast for a moment, so wait until short animations have ended.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().endTime) < 2000).map((a) => a.finished)));
  // SHOTS=folder keeps a picture of every page that is checked.
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${page.viewportSize()!.width}${new URL(page.url()).pathname.replace(/[0-9a-f-]{36}/, "id").replaceAll("/", "_")}.png`, fullPage: true });
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${new URL(page.url()).pathname} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.html.slice(0, 160)).join(" | ")}`)).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${page.url()} is wider than the screen`).toBeLessThanOrEqual(0);
}

/** Creates an account, fills in a mentor profile and sends it for review. */
export async function applyAsMentor(mentor: Page, name: string, tag: string, ownLink = true) {
  await signUp(mentor, name, "Share my expertise");
  await mentor.getByLabel(/Mentor Terms/).check();
  await button(mentor, "Start my profile").click();
  await mentor.waitForURL(/\/mentor/);
  await mentor.goto("/mentor/profile");
  await mentor.getByLabel("Headline").fill(`Bakery pricing ${tag}`);
  await mentor.getByLabel("Biography").fill("I ran two bakeries for twelve years. I help small shops set prices, follow cash and keep their regular customers.");
  await mentor.getByLabel("Business", { exact: true }).check();
  await mentor.getByLabel("Skills, separated by commas").fill("Pricing, Cash flow");
  await mentor.getByLabel("English", { exact: true }).check();
  await mentor.getByLabel("Price per session").fill("15000");
  if (ownLink) await mentor.getByLabel("Your meeting link").fill("https://meet.google.com/bakery");
  await button(mentor, "Save changes").click();
  await expect(mentor.getByText("Profile saved")).toBeVisible();
  await button(mentor, "Add to profile").first().click();
  const dialog = mentor.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Owner of two bakeries");
  await dialog.getByLabel("Start year").fill("2010");
  await button(mentor, "Add to profile").last().click();
  await expect(mentor.getByText("Owner of two bakeries").first()).toBeVisible();
  await button(mentor, "Check my profile").click();
  await expect(mentor.getByText(/software/i).first()).toBeVisible();
  await healthy(mentor);
  await mentor.goto("/mentor/availability");
  for (let i = 0; i < 7; i++) await mentor.getByRole("button", { name: /Add hours/ }).nth(i).click();
  await button(mentor, "Save hours").click();
  await expect(mentor.getByText("Hours saved")).toBeVisible();
  await healthy(mentor);
  await mentor.goto("/mentor");
  await button(mentor, "Send for review").click();
  await expect(mentor.getByText("Sent for review.", { exact: false }).first()).toBeVisible();
}
export async function newAdmin(admin: Page, tag: string) {
  const email = await signUp(admin, `Admin ${tag}`, "Find guidance");
  await admin.goto("/admin");
  await expect(admin.getByText("This page does not exist")).toBeVisible();
  execSync(`npm run admin:grant -- ${email}`, { env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL, APP_ENV: "test", AUTH_SECRET: "a".repeat(64), ENCRYPTION_KEY: "b".repeat(64), CRON_SECRET: "c".repeat(32) }, stdio: "pipe" });
}
export async function approve(admin: Page, name: string) {
  await admin.goto("/admin/applications");
  await healthy(admin);
  const row = admin.locator("section").filter({ has: admin.getByRole("heading", { name }) });
  await button(admin, "Approve").and(row.getByRole("button")).click();
  await expect(admin.getByRole("heading", { name })).toBeHidden();
}
/** From the mentor's public page to a sent request. Gives the address of the booking. */
export async function request(seeker: Page, day: number) {
  await seeker.locator("fieldset").filter({ hasText: "Choose a day" }).getByRole("radio").nth(day).check();
  await seeker.locator("fieldset").filter({ hasText: "Choose a time" }).getByRole("radio").first().check();
  await seeker.getByLabel("What do you need help with?").fill("My bread sells well but I do not make a profit.");
  await button(seeker, "Request session").click();
  await seeker.waitForURL(/\/bookings\/.+/);
  return new URL(seeker.url()).pathname;
}
export async function pay(seeker: Page, booking: string, answer: "successful" | "failed") {
  await seeker.goto(booking);
  await seeker.getByRole("button", { name: /^Pay now/ }).click();
  await seeker.waitForURL(/checkout\/test/);
  await seeker.getByRole("button", { name: new RegExp(answer) }).click();
  await seeker.waitForURL(/\/bookings\//);
}
