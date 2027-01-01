import { expect, test, type Page } from "@playwright/test";
import { applyAsMentor, approve, button, healthy, newAdmin, PASSWORD, pay, request, signUp, sql, visitor } from "./helpers";

/** The whole marketplace, by clicking only. The single shortcut is time: the session is moved to yesterday in the database. */
test("from two new accounts to a reviewed, paid session", async ({ browser, contextOptions }) => {
  test.setTimeout(150_000);
  const tag = Math.random().toString(36).slice(2, 8), name = `Mariam ${tag}`;
  const mentor = await visitor(browser, contextOptions), seeker = await visitor(browser, contextOptions), admin = await visitor(browser, contextOptions);

  await test.step("the mentor signs up and builds a profile", async () => {
    await applyAsMentor(mentor, name, tag);
  });

  await test.step("an administrator approves it", async () => {
    await newAdmin(admin, tag);
    await approve(admin, name);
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
    await request(seeker, 3);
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
    await pay(seeker, booking, "failed");
    await expect(seeker.getByText("The payment did not go through", { exact: false })).toBeVisible();
    await pay(seeker, booking, "successful");
    await expect(seeker.getByText("Payment confirmed.", { exact: false })).toBeVisible();
    await expect(seeker.getByRole("link", { name: "Join meeting" })).toHaveAttribute("href", "https://meet.google.com/bakery");
  });
  const box = (p: Page) => p.getByRole("main").getByRole("textbox", { name: "Write a message" });
  await test.step("a phone number is not delivered; an administrator can correct a mistake", async () => {
    await button(seeker, `Write to ${name}`).click();
    await seeker.waitForURL(/\/messages\//);
    const chat = new URL(seeker.url()).pathname, text = `The bakery used to have the number 07 12 34 56 78 ${tag}`;
    await mentor.goto(chat);
    await box(seeker).fill(text);
    await button(seeker, "Send").click();
    await expect(seeker.getByText("This was not sent.", { exact: false })).toBeVisible();
    await expect(box(seeker)).toHaveValue(text);
    await seeker.getByRole("link", { name: "How this protects you" }).click();
    await expect(seeker.getByText(text)).toBeVisible();
    await healthy(seeker);
    await button(seeker, "This was a mistake").click();
    await seeker.getByRole("dialog").getByRole("textbox").fill("It is an old number that no longer exists.");
    await seeker.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
    await expect(seeker.getByText("Second look asked")).toBeVisible();
    await expect(mentor.getByText(text)).toBeHidden();
    await admin.goto("/admin/moderation");
    await healthy(admin);
    await admin.locator("section, li, form").filter({ hasText: text }).last().getByRole("button", { name: "It was fine" }).click();
    await expect(admin.getByText(text)).toBeHidden();
    // Nobody reloads this page: the message appears by itself.
    await expect(mentor.getByText(text)).toBeVisible();
    await seeker.goto(booking);
  });
  await test.step("they write to each other, with a file, and see it arrive", async () => {
    await button(seeker, `Write to ${name}`).click();
    await seeker.waitForURL(/\/messages\//);
    await box(seeker).fill("Shall I prepare my recipe costs?");
    await button(seeker, "Send").click();
    await expect(seeker.getByText("Shall I prepare my recipe costs?").last()).toBeVisible();
    await expect(seeker.getByText("Read", { exact: true })).toBeVisible();
    await mentor.goto("/messages");
    await healthy(mentor);
    await mentor.getByRole("main").getByRole("link", { name: new RegExp(`Seeker ${tag}`) }).first().click();
    await mentor.getByLabel("Write a message").fill("Yes, and last month's sales.");
    await mentor.locator("input[type=file]").setInputFiles({ name: "template.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 template") });
    await button(mentor, "Send").click();
    await expect(seeker.getByText("Yes, and last month's sales.")).toBeVisible();
    const file = await seeker.getByRole("link", { name: /PDF|document/i }).getAttribute("href");
    expect((await seeker.request.get(file!)).status()).toBe(200);
    expect((await admin.request.get(file!)).status()).toBe(404);
    await healthy(seeker);
    await admin.goto(new URL(seeker.url()).pathname);
    await expect(admin.getByText("This page does not exist")).toBeVisible();
  });
  await test.step("after the session, it is completed and reviewed", async () => {
    await sql("update bookings set starts_at = now() - interval '26 hours', ends_at = now() - interval '25 hours' where id = $1", [booking.split("/").pop()]);
    await mentor.goto(booking);
    await button(mentor, "Mark as completed").click();
    await mentor.getByRole("dialog").getByRole("button", { name: "Mark as completed" }).click();
    await expect(mentor.getByText("Completed", { exact: true }).first()).toBeVisible();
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
    for (const p of ["/admin", "/admin/users", "/admin/verification", "/admin/reports", "/admin/disputes", "/admin/bookings", "/admin/transactions", "/admin/commission", "/admin/moderation?view=done", "/admin/categories", "/admin/privacy", "/admin/support", "/admin/audit"]) { await admin.goto(p); await healthy(admin); }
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
