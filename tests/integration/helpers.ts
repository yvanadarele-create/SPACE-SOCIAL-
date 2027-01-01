import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { expect } from "vitest";
import { db, schema } from "@/db";
import { loadActor, type Actor } from "@/server/actor";
import { auth } from "@/server/auth";
import { setupAccount } from "@/server/services/account";
import { decideApplication } from "@/server/services/admin";
import { requestBooking, respondToBooking } from "@/server/services/bookings";
import { slotsForMentor } from "@/server/services/discovery";
import { addExperience, becomeMentor, publishProfile, saveMentorProfile, setAvailability } from "@/server/services/mentors";
import { simulateTestPayment, startCheckout } from "@/server/services/payments";
import { seedCategories } from "../../scripts/seed-categories";

export const PASSWORD = "correct horse battery";
export const actorOf = async (a: { id: string }) => (await loadActor(a.id))!;
export async function person(name = "Person", tz = "UTC"): Promise<Actor> {
  const r = await auth().api.signUpEmail({ body: { email: `${randomUUID()}@example.test`, name, password: PASSWORD } });
  await setupAccount(r.user.id, "en", tz);
  return actorOf(r.user);
}
export async function administrator() {
  const a = await person("Admin");
  await db.insert(schema.userRoles).values({ userId: a.id, role: "admin" });
  return actorOf(a);
}
export async function category(slug: string) {
  await seedCategories();
  return (await db.select().from(schema.expertiseCategories).where(eq(schema.expertiseCategories.slug, slug)))[0];
}
type Opts = { name?: string; price?: number; currency?: string; category?: string; skills?: string[]; languages?: string[]; publish?: boolean };
export async function mentor(o: Opts = {}): Promise<Actor> {
  const p = await person(o.name ?? "Mentor");
  await becomeMentor(p);
  const a = await actorOf(p);
  await saveMentorProfile(a, {
    headline: "Practical help from real work", bio: "I have run a small company for ten years and I like to explain things step by step, with examples.", categoryIds: [(await category(o.category ?? "business")).id],
    skills: o.skills ?? ["Pricing"], languages: o.languages ?? ["en"], priceMinor: o.price ?? 10_000, currency: o.currency ?? "XOF", sessionMinutes: 60, minNoticeHours: 1, meetingUrl: "https://meet.example.com/room",
  });
  await addExperience(a, { kind: "experience", title: "Shop owner", startYear: 2012 });
  await setAvailability(a, [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "08:00", end: "20:00" })));
  if (o.publish !== false) {
    await publishProfile(a);
    await decideApplication(await administrator(), a.id, true);
  }
  return actorOf(a);
}
export const slotAfter = async (mentorId: string, hours = 48, skip = 0) => (await slotsForMentor(mentorId, 20)).filter((s) => s.getTime() > Date.now() + hours * 3_600_000)[skip];
export async function booked(seeker: Actor, m: Actor, state: "requested" | "accepted" | "confirmed" = "confirmed", skip = 0) {
  const b = await requestBooking(seeker, { mentorId: m.id, startsAt: await slotAfter(m.id, 48, skip), description: "I need help with the prices of my shop." });
  if (state !== "requested") await respondToBooking(m, b.id, true);
  if (state === "confirmed" && b.priceMinor) await simulateTestPayment(seeker, (await startCheckout(seeker, b.id)).split("/").pop()!, "succeeded");
  return bookingRow(b.id);
}
export const bookingRow = async (id: string) => (await db.select().from(schema.bookings).where(eq(schema.bookings.id, id)))[0];
/** Moves a booking into the past, as if the days had gone by. */
export const shift = async (id: string, hours: number) => {
  const b = await bookingRow(id), ms = hours * 3_600_000;
  await db.update(schema.bookings).set({ startsAt: new Date(b.startsAt.getTime() - ms), endsAt: new Date(b.endsAt.getTime() - ms) }).where(eq(schema.bookings.id, id));
  return bookingRow(id);
};
export const refuses = (p: Promise<unknown>, code: string) => expect(p).rejects.toMatchObject({ code });
