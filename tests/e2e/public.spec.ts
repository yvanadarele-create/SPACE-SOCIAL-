import { expect, test } from "@playwright/test";
import { button, healthy, PASSWORD, signUp, visitor } from "./helpers";

const LEGAL = ["privacy", "terms", "guidelines", "mentor-terms", "booking", "payments", "cookies", "ai"].map((s) => `/legal/${s}`);
const PAGES = ["/", "/mentors", "/how-it-works", "/become-a-mentor", "/about", "/contact", "/help", "/sign-in", "/sign-up", "/forgot-password", ...LEGAL];

for (const lang of ["", "/fr"]) test(`public pages are accessible and every link leads somewhere ${lang || "/en"}`, async ({ page, request }) => {
  const links = new Set<string>();
  for (const p of PAGES) {
    const r = await page.goto(lang + p);
    expect(r?.status(), p).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", lang ? "fr" : "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await healthy(page);
    for (const h of await page.locator("a[href]").evaluateAll((a) => a.map((x) => (x as HTMLAnchorElement).href))) if (h.startsWith("http://localhost")) links.add(h.split("#")[0]);
    expect(await page.locator('a[href="#"], a:not([href])').count(), `${p} has a dead link`).toBe(0);
  }
  const bad = (await Promise.all([...links].map(async (l) => { const r = await request.get(l); return r.ok() && !(await r.text()).includes("This page does not exist</h1>") ? null : `${r.status()} ${l}`; }))).filter(Boolean);
  expect(bad).toEqual([]);
});
test("private areas send visitors to sign in, and hide from the wrong role", async ({ browser, contextOptions }) => {
  const page = await visitor(browser, contextOptions);
  for (const p of ["/seeker", "/mentor", "/settings", "/messages", "/admin", "/notifications"]) { await page.goto(p); await expect(page, p).toHaveURL(/sign-in/); }
  await signUp(page, "Plain Seeker", "Find guidance");
  await page.goto("/admin/users");
  await expect(page.getByText("This page does not exist")).toBeVisible();
  await page.goto("/mentor/earnings");
  await expect(page).not.toHaveURL(/earnings/);
});
test("signing in, a wrong password and signing out", async ({ browser, contextOptions, isMobile }) => {
  const page = await visitor(browser, contextOptions), email = await signUp(page, "Kofi", "Find guidance");
  await page.goto("/seeker");
  if (isMobile) await page.getByRole("button", { name: /Menu/ }).click();
  await button(page, "Sign out").filter({ visible: true }).click();
  await expect(page).not.toHaveURL(/seeker/);
  await page.goto("/seeker");
  await expect(page).toHaveURL(/sign-in/);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await button(page, "Sign in").click();
  await expect(page.getByRole("alert").filter({ hasText: /\w/ })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await button(page, "Sign in").click();
  await expect(page).toHaveURL(/\/seeker|onboarding/);
});
test("the discovery assistant answers, says it is software and offers a person", async ({ page }) => {
  await page.goto("/mentors");
  await page.getByText("Not sure what to search for?").click();
  await page.getByLabel("Describe what you need").fill("I want to open a bakery and need help with my budget, in French");
  await button(page, "Suggest mentors").click();
  await expect(page.getByText("This answer comes from software, not from a person.")).toBeVisible();
  await expect(page.getByRole("link", { name: /person/i }).first()).toBeVisible();
  await healthy(page);
});
test("the language switch keeps the page", async ({ page, isMobile }) => {
  await page.goto("/how-it-works");
  if (isMobile) await page.getByRole("button", { name: /Menu/ }).click();
  await page.getByRole("combobox", { name: /language/i }).filter({ visible: true }).selectOption({ label: "Français" });
  await expect(page).toHaveURL(/\/fr\/how-it-works/);
});
