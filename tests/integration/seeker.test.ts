import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { auth } from "@/server/auth";
import { getPreferences, savePreferences, updateProfile } from "@/server/services/account";
import { cancelBooking, completeBooking, proposeReschedule, answerReschedule, requestBooking, runBookingJobs } from "@/server/services/bookings";
import { getPublicMentor, recommendForSeeker, searchMentors } from "@/server/services/discovery";
import { getConversation, openConversation, sendMessage } from "@/server/services/messaging";
import { simulateTestPayment, startCheckout } from "@/server/services/payments";
import { cancelDeletion, exportData, requestDeletion, runPrivacyJobs } from "@/server/services/privacy";
import { leaveReview } from "@/server/services/trust";
import { actorOf, booked, bookingRow, category, mentor, PASSWORD, person, refuses, shift, slotAfter } from "./helpers";

describe("accounts", () => {
  it("registers with the seeker role and signs in", async () => {
    const a = await person("Awa");
    expect(a.roles).toEqual(["seeker"]);
    const r = await auth().api.signInEmail({ body: { email: a.email, password: PASSWORD } });
    expect(r.user.id).toBe(a.id);
    await expect(auth().api.signInEmail({ body: { email: a.email, password: "wrong password 1" } })).rejects.toThrow();
  });
  it("updates the profile and preferences", async () => {
    const a = await person();
    await updateProfile(a, { displayName: "New Name", country: "Togo", timezone: "Africa/Lome", locale: "fr" });
    await savePreferences(a, { categoryIds: [(await category("finance")).id], languages: ["fr"], goal: "Budget" });
    expect(await actorOf(a)).toMatchObject({ displayName: "New Name", timezone: "Africa/Lome", locale: "fr", onboarded: true });
    expect((await getPreferences(a.id))?.goal).toBe("Budget");
  });
});

describe("finding a mentor", () => {
  it("finds listed mentors by words without accents, and hides unpublished ones", async () => {
    const shown = await mentor({ name: "Éloïse Findable", skills: ["Apiculture"] });
    await mentor({ name: "Hidden Person", skills: ["Apiculture"], publish: false });
    const { mentors } = await searchMentors({ q: "eloise apiculture" });
    expect(mentors.map((m) => m.id)).toEqual([shown.id]);
    expect((await searchMentors({ skill: "apiculture" })).mentors).toHaveLength(1);
  });
  it("filters by price, language and verification", async () => {
    const m = await mentor({ name: "Filter Person", skills: ["Beekeeping"], languages: ["pt"], price: 2000, currency: "USD" });
    const ids = async (f: object) => (await searchMentors({ skill: "Beekeeping", ...f })).mentors.map((x) => x.id);
    expect(await ids({ language: "pt", currency: "USD", maxPriceMinor: 2000 })).toEqual([m.id]);
    expect(await ids({ currency: "USD", maxPriceMinor: 1999 })).toEqual([]);
    expect(await ids({ language: "fr" })).toEqual([]);
    expect(await ids({ verified: true })).toEqual([]);
  });
  it("recommends from preferences and says why", async () => {
    const m = await mentor({ name: "Family Helper", category: "family", languages: ["fr"] });
    const s = await person();
    await savePreferences(s, { categoryIds: [(await category("family")).id], languages: ["fr"] });
    const [first] = await recommendForSeeker(s);
    expect(first.mentor.id).toBe(m.id);
    expect(first.reasons).toEqual(expect.arrayContaining(["category", "language"]));
  });
});

describe("booking and paying", () => {
  it("goes from request to paid, completed and reviewed", async () => {
    const s = await person("Seeker"), m = await mentor();
    const b = await booked(s, m);
    expect(b).toMatchObject({ status: "confirmed", paymentStatus: "paid", priceMinor: 10_000, feeMinor: 1_500, meetingUrl: "https://meet.example.com/room" });
    await refuses(completeBooking(m, b.id), "too_early");
    await refuses(leaveReview(s, { bookingId: b.id, rating: 5, comment: "Very useful session." }), "not_reviewable");
    await shift(b.id, 24 * 30);
    await completeBooking(m, b.id);
    await leaveReview(s, { bookingId: b.id, rating: 4, comment: "Very useful session." });
    await refuses(leaveReview(s, { bookingId: b.id, rating: 1, comment: "A second review." }), "already_reviewed");
    const [p] = await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, m.id));
    expect(p.ratingAvg100).toBe(400);
  });
  it("confirms a free session as soon as the mentor accepts", async () => {
    expect(await booked(await person(), await mentor({ price: 0 }), "accepted")).toMatchObject({ status: "confirmed", paymentStatus: "not_required" });
  });
  it("keeps the booking unconfirmed when the payment fails, and allows another try", async () => {
    const s = await person(), b = await booked(s, await mentor(), "accepted");
    await simulateTestPayment(s, (await startCheckout(s, b.id)).split("/").pop()!, "failed");
    expect(await bookingRow(b.id)).toMatchObject({ status: "awaiting_payment", paymentStatus: "failed" });
    await simulateTestPayment(s, (await startCheckout(s, b.id)).split("/").pop()!, "succeeded");
    expect((await bookingRow(b.id)).status).toBe("confirmed");
  });
  it("never confirms two bookings for the same time", async () => {
    const m = await mentor(), a = await person(), c = await person();
    const startsAt = await slotAfter(m.id);
    const one = await requestBooking(a, { mentorId: m.id, startsAt, description: "First person asks for this time." });
    const two = await requestBooking(c, { mentorId: m.id, startsAt, description: "Second person asks for this time." });
    const { respondToBooking } = await import("@/server/services/bookings");
    const r = await Promise.allSettled([respondToBooking(m, one.id, true), respondToBooking(m, two.id, true)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("refuses a time outside the mentor's hours", async () => {
    const m = await mentor(), d = new Date(await slotAfter(m.id));
    d.setUTCHours(3);
    await refuses(requestBooking(await person(), { mentorId: m.id, startsAt: d, description: "Three in the morning please." }), "slot_unavailable");
  });
  it("applies the cancellation rules", async () => {
    const s = await person(), m = await mentor();
    const early = await booked(s, m, "confirmed", 0), late = await booked(s, m, "confirmed", 1), byMentor = await booked(s, m, "confirmed", 2);
    await cancelBooking(s, early.id, "Plans changed");
    expect(await bookingRow(early.id)).toMatchObject({ status: "refunded", paymentStatus: "refunded" });
    const hours = (b: { startsAt: Date }) => (b.startsAt.getTime() - Date.now()) / 3_600_000;
    await shift(late.id, Math.floor(hours(late)) - 5);
    await cancelBooking(s, late.id, "Too late for a refund");
    expect(await bookingRow(late.id)).toMatchObject({ status: "cancelled", paymentStatus: "paid" });
    await shift(byMentor.id, Math.floor(hours(byMentor)) - 9);
    await cancelBooking(m, byMentor.id, "Mentor is ill");
    expect(await bookingRow(byMentor.id)).toMatchObject({ status: "refunded", paymentStatus: "refunded" });
  });
  it("moves a session only when the other person agrees", async () => {
    const s = await person(), m = await mentor(), b = await booked(s, m), to = await slotAfter(m.id, 96);
    await proposeReschedule(s, b.id, to);
    await refuses(answerReschedule(s, b.id, true), "forbidden");
    expect((await bookingRow(b.id)).startsAt).toEqual(b.startsAt);
    await answerReschedule(m, b.id, true);
    expect((await bookingRow(b.id)).startsAt).toEqual(to);
  });
  it("expires old requests and completes past sessions by itself", async () => {
    const s = await person(), m = await mentor(), req = await booked(s, m, "requested", 0), done = await booked(s, m, "confirmed", 1);
    await shift(req.id, 24 * 30); await shift(done.id, 24 * 30);
    await runBookingJobs();
    expect((await bookingRow(req.id)).status).toBe("cancelled");
    expect((await bookingRow(done.id)).status).toBe("completed");
  });
});

describe("messages", () => {
  it("delivers messages between the two people", async () => {
    const s = await person(), m = await mentor(), id = await openConversation(s, m.id);
    await sendMessage(s, id, "Hello");
    await sendMessage(m, id, "Welcome");
    expect((await getConversation(m, id)).messages.map((x) => x.body)).toEqual(["Hello", "Welcome"]);
  });
});

describe("privacy", () => {
  it("exports only the person's own data, without secrets", async () => {
    const s = await person("Export Me"), text = JSON.stringify(await exportData(s));
    expect(text).toContain("Export Me");
    expect(text).not.toMatch(/"password"|"token"/);
  });
  it("hides at once, can be undone, and erases after 14 days", async () => {
    const m = await mentor({ name: "Leaving Soon" }), slug = (await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, m.id)))[0].slug;
    const s = await person(), conv = await openConversation(s, m.id);
    await sendMessage(m, conv, "My private address");
    await requestDeletion(m);
    expect(await getPublicMentor(slug)).toBeNull();
    await cancelDeletion(await actorOf(m));
    expect((await actorOf(m)).status).toBe("active");
    await requestDeletion(await actorOf(m));
    await runPrivacyJobs(new Date(Date.now() + 13 * 86_400_000));
    expect((await actorOf(m)).status).toBe("deletion_pending");
    await runPrivacyJobs(new Date(Date.now() + 15 * 86_400_000));
    const gone = await actorOf(m);
    expect(gone).toMatchObject({ status: "deleted", displayName: "Deleted user" });
    expect(gone.email).not.toBe(m.email);
    expect((await getConversation(s, conv)).messages[0].body).toBe("");
    await expect(auth().api.signInEmail({ body: { email: m.email, password: PASSWORD } })).rejects.toThrow();
  });
});
