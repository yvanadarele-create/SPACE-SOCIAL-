import { execSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { button, healthy, PASSWORD, signUp, sql, visitor } from "./helpers";

/** The whole marketplace, by clicking only. The single shortcut is time: the session is moved to yesterday in the database. */
test("from two new accounts to a reviewed, paid session", async ({ browser, contextOptions }) => {
  test.setTimeout(150_000);
  const tag = Math.random().toString(36).slice(2, 8), name = `Mariam ${tag}`;
  const mentor = await visitor(browser, contextOptions), seeker = await visitor(browser, contextOptions), admin = await visitor(browser, contextOptions);

  await test.step("the mentor signs up and builds a profile", async () => {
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
    await mentor.getByLabel("Your meeting link").fill("https://meet.example.com/bakery");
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
  });

  await test.step("an administrator approves it", async () => {
    const email = await signUp(admin, `Admin ${tag}`, "Find guidance");
    await admin.goto("/admin");
    await expect(admin.getByText("This page does not exist")).toBeVisible();
    execSync(`npm run admin:grant -- ${email}`, { env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL, APP_ENV: "test", AUTH_SECRET: "a".repeat(64), ENCRYPTION_KEY: "b".repeat(64), CRON_SECRET: "c".repeat(32) }, stdio: "pipe" });
    await admin.goto("/admin/applications");
    await healthy(admin);
    const row = admin.locator("section").filter({ has: admin.getByRole("heading", { name }) });
    await button(admin, "Approve").and(row.getByRole("button")).click();
    await expect(admin.getByRole("heading", { name })).toBeHidden();
  });

  await test.step("the seeker finds the mentor and asks for a session", async () => {
    await signUp(seeker, `Seeker ${tag}`, "Find guidance");
    await seeker.goto("/mentors");
    await seeker.locator("input[name=q]").filter({ visible: true }).first().fill(tag);
    await seeker.keyboard.press("Enter");
    await seeker.getByRole("link", { name }).first().click();
    await expect(seeker.getByRole("heading", { level: 1, name })).toBeVisible();
    await healthy(seeker);
    await seeker.getByRole("button", { name: new RegExp(`^Save .*${name}`) }).click();
    await expect(seeker.getByText("Mentor saved")).toBeVisible();
    await seeker.locator("fieldset").filter({ hasText: "Choose a day" }).getByRole("radio").nth(3).check();
    await seeker.locator("fieldset").filter({ hasText: "Choose a time" }).getByRole("radio").first().check();
    await seeker.getByLabel("What do you need help with?").fill("My bread sells well but I do not make a profit.");
    await button(seeker, "Request session").click();
    await seeker.waitForURL(/\/bookings\//);
    await expect(seeker.getByText("Request sent.", { exact: false })).toBeVisible();
    await healthy(seeker);
  });

  const booking = new URL(seeker.url()).pathname;
  await test.step("the mentor accepts", async () => {
    await mentor.goto("/mentor/requests");
    await healthy(mentor);
    await button(mentor, "Accept").click();
    await expect(mentor.getByText("Request accepted")).toBeVisible();
    await mentor.goto(booking);
    await expect(mentor.getByText("Waiting for the Seeker to pay.")).toBeVisible();
  });
  await test.step("a failed payment changes nothing, a successful one confirms", async () => {
    await seeker.goto(booking);
    for (const [answer, result] of [["fail", "The payment did not go through"], ["succe", "Payment confirmed."]]) {
      await seeker.getByRole("button", { name: /^Pay now/ }).click();
      await seeker.waitForURL(/checkout\/test/);
      await seeker.getByRole("button", { name: new RegExp(answer, "i") }).click();
      await seeker.waitForURL(/\/bookings\//);
      await expect(seeker.getByText(result, { exact: false })).toBeVisible();
    }
    await expect(seeker.getByRole("link", { name: "Join meeting" })).toHaveAttribute("href", "https://meet.example.com/bakery");
  });
  await test.step("they write to each other", async () => {
    await button(seeker, `Write to ${name}`).click();
    await seeker.waitForURL(/\/messages\//);
    const box = seeker.getByRole("main").getByRole("textbox");
    await box.fill("Shall I prepare my recipe costs?");
    await button(seeker, "Send").click();
    await expect(seeker.getByText("Shall I prepare my recipe costs?").last()).toBeVisible();
    await mentor.goto("/messages");
    await healthy(mentor);
    await mentor.getByRole("main").getByRole("link", { name: new RegExp(`Seeker ${tag}`) }).first().click();
    await mentor.getByRole("main").getByRole("textbox").fill("Yes, and last month's sales.");
    await button(mentor, "Send").click();
    await expect(seeker.getByText("Yes, and last month's sales.")).toBeVisible({ timeout: 15_000 });
    await healthy(seeker);
    await admin.goto(new URL(seeker.url()).pathname);
    await expect(admin.getByText("This page does not exist")).toBeVisible();
  });
  await test.step("after the session, it is completed and reviewed", async () => {
    await sql("update bookings set starts_at = now() - interval '26 hours', ends_at = now() - interval '25 hours' where id = $1", [booking.split("/").pop()]);
    await mentor.goto(booking);
    await button(mentor, "Mark as completed").click();
    await mentor.getByRole("dialog").getByRole("button", { name: "Mark as completed" }).click();
    await expect(mentor.getByText("Completed").first()).toBeVisible();
    await seeker.goto(booking);
    await seeker.getByRole("radio").nth(4).check();
    await seeker.getByLabel("What was useful?").fill("Clear method, I changed my prices the same day.");
    await button(seeker, "Publish review").click();
    await expect(seeker.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
  });
  await test.step("everyone sees the result", async () => {
    await mentor.goto("/mentor/earnings");
    await expect(mentor.getByText(/12,750/).first()).toBeVisible();
    await healthy(mentor);
    for (const p of ["/seeker", "/seeker/bookings", "/seeker/saved", "/seeker/payments", "/seeker/reviews", "/notifications", "/settings"]) { await seeker.goto(p); await healthy(seeker); }
    for (const p of ["/mentor", "/mentor/sessions", "/mentor/reviews"]) { await mentor.goto(p); await healthy(mentor); }
    for (const p of ["/admin", "/admin/users", "/admin/verification", "/admin/reports", "/admin/disputes", "/admin/bookings", "/admin/transactions", "/admin/categories", "/admin/privacy", "/admin/support", "/admin/audit"]) { await admin.goto(p); await healthy(admin); }
  });
  await test.step("the seeker downloads their data and deletes the account", async () => {
    await seeker.goto("/settings");
    const download = seeker.waitForEvent("download");
    await seeker.getByText("Download a copy of my data").click();
    expect((await download).suggestedFilename()).toMatch(/\.json$/);
    await button(seeker, "Delete account").first().click();
    const dialog = seeker.getByRole("dialog");
    await dialog.getByLabel("Your password").fill(PASSWORD);
    await dialog.getByRole("checkbox").check();
    await dialog.getByRole("button", { name: "Delete account" }).click();
    await expect.poll(async () => (await sql("select status from users where email = (select email from users u join bookings b on b.seeker_id = u.id where b.id = $1)", [booking.split("/").pop()]))[0].status).toBe("deletion_pending");
  });
});
