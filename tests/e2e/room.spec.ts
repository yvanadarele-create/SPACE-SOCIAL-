import { expect, test, type Page } from "@playwright/test";
import { applyAsMentor, approve, button, healthy, newAdmin, pay, request, signUp, sql, visitor } from "./helpers";

test.skip(!process.env.LIVEKIT_URL, "Needs a video server: see docs/testing.md");
test.use({ launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }, permissions: ["camera", "microphone"] });

/** Two real browsers in one real room, with an invented camera and microphone. */
test("a private video session between two people", async ({ browser, contextOptions }) => {
  test.setTimeout(150_000);
  const tag = Math.random().toString(36).slice(2, 8), name = `Nadia ${tag}`, options = { ...contextOptions, permissions: ["camera", "microphone"] };
  const mentor = await visitor(browser, options), seeker = await visitor(browser, options), admin = await visitor(browser, options);
  await Promise.all([applyAsMentor(mentor, name, tag, false), newAdmin(admin, tag), signUp(seeker, `Paul ${tag}`, "Find guidance")]);
  await approve(admin, name);
  const slug = (await sql("select slug from mentor_profiles p join profiles r on r.user_id = p.user_id where r.display_name = $1", [name]))[0].slug;
  await seeker.goto(`/mentors/${slug}`);
  const booking = await request(seeker, 3), room = `${booking}/room`;
  await mentor.goto(booking);
  await button(mentor, "Accept").click();
  await expect(mentor.getByText("Waiting for the Seeker to pay.")).toBeVisible();
  await pay(seeker, booking, "successful");
  await seeker.goto(room);
  await expect(seeker.getByText(/The room opens 15 minutes before/)).toBeVisible();
  await expect(button(seeker, "Join session")).toBeHidden();
  await sql("update bookings set starts_at = now() + interval '5 minutes', ends_at = now() + interval '65 minutes' where id = $1", [booking.split("/").pop()]);

  const moving = (p: Page, label: string) => expect.poll(() => p.getByLabel(label, { exact: true }).evaluateAll((v) => v.some((x) => x instanceof HTMLVideoElement && x.videoWidth > 0 && x.currentTime > 0)), { timeout: 15_000 }).toBe(true);
  for (const p of [seeker, mentor]) { await p.goto(room); await healthy(p); await button(p, "Join session").click(); }
  await moving(seeker, name);
  await moving(mentor, `Paul ${tag}`);
  await expect.poll(() => seeker.locator("audio").evaluateAll((a) => a.some((x) => (x as HTMLAudioElement).currentTime > 0))).toBe(true);
  await healthy(seeker);
  await button(mentor, "Turn camera off").click();
  await expect(seeker.getByText("Camera off")).toBeVisible();
  await button(seeker, "Leave").click();
  await expect(seeker.getByText("You left the room")).toBeVisible();
  await expect(mentor.getByText(`Waiting for Paul ${tag} to join`)).toBeVisible();
  await admin.goto(room);
  await expect(admin.getByText("This page does not exist")).toBeVisible();
});
