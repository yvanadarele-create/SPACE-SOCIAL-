import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import { isMeetingUrl } from "@/server/adapters/meeting";
import { subscribe } from "@/server/live";
import { updateProfile } from "@/server/services/account";
import { cancelBooking, completeBooking, openDispute, requestBooking, setMeetingUrl } from "@/server/services/bookings";
import { commissionHistory, currentCommissionBps, setCommission } from "@/server/services/commission";
import { searchMentors } from "@/server/services/discovery";
import { mentorBalances, mentorSessionCounts } from "@/server/services/earnings";
import { readFileFor } from "@/server/services/files";
import { addDayOff, savePayoutDetails, setAvailability } from "@/server/services/mentors";
import { getConversation, markConversationRead, markDelivered, openConversation, sendMessage } from "@/server/services/messaging";
import { appealModeration, decideModeration, listModeration, moderationOf, myModeration, strikes } from "@/server/services/moderation";
import { adminRefund, applyPayoutWebhook, beginWebhook, endWebhook, mentorPayouts, requestPayout, updatePayout } from "@/server/services/payments";
import { eraseUser, exportData } from "@/server/services/privacy";
import { reconcile } from "@/server/services/reconcile";
import { enterRoom } from "@/server/services/room";
import { createReport, leaveReview } from "@/server/services/trust";
import { actorOf, administrator, booked, bookingRow, mentor, person, refuses, shift, slotAfter } from "./helpers";

const pdf = () => new File([Buffer.from("%PDF-1.4\n%%EOF")], "call me 0712345678.pdf", { type: "application/pdf" });
async function pair() {
  const s = await person("Seeker"), m = await mentor();
  return { s, m, id: await openConversation(s, m.id) };
}

describe("contact sharing in messages", () => {
  it("does not deliver a telephone number, tells nobody else, and keeps a record", async () => {
    const { s, m, id } = await pair();
    await refuses(sendMessage(s, id, "Call me on +225 07 12 34 56 78"), "contact_sharing");
    expect((await getConversation(m, id)).messages).toHaveLength(0);
    expect(await db.select().from(schema.notifications).where(eq(schema.notifications.userId, m.id)).then((r) => r.filter((n) => n.type === "message_received"))).toHaveLength(0);
    expect((await myModeration(s))[0]).toMatchObject({ place: "message", signals: ["phone"], status: "open" });
    await sendMessage(s, id, "Hello, can we talk about my shop?");
    expect((await getConversation(m, id)).messages).toHaveLength(1);
  });
  it("sees a number sent in pieces", async () => {
    const { s, id } = await pair();
    await sendMessage(s, id, "07 12");
    await sendMessage(s, id, "34");
    await refuses(sendMessage(s, id, "56 78"), "contact_sharing");
  });
  it("delivers a doubtful message and asks a person to look", async () => {
    const { s, m, id } = await pair();
    expect((await sendMessage(s, id, "I sell clothes on WhatsApp")).flagged).toBe(true);
    expect((await getConversation(m, id)).messages).toHaveLength(1);
    expect(await strikes(s.id)).toBe(0);
  });
  it("covers requests, reasons, reviews, profiles and names", async () => {
    const s = await person(), m = await mentor();
    await refuses(requestBooking(s, { mentorId: m.id, startsAt: await slotAfter(m.id), description: "Write to me at ana.k@gmail.com before the session" }), "contact_sharing");
    await refuses(updateProfile(s, { displayName: "Ana 0712345678 call", timezone: "UTC", locale: "en" }), "contact_sharing");
    const b = await booked(s, m);
    await refuses(cancelBooking(s, b.id, "Add me on WhatsApp instead"), "contact_sharing");
    expect((await bookingRow(b.id)).status).toBe("confirmed");
    await shift(b.id, 24 * 30);
    await completeBooking(m, b.id);
    await refuses(leaveReview(s, { bookingId: b.id, rating: 5, comment: "Great, reach them on instagram.com/mentor" }), "contact_sharing");
  });
  it("calls an administrator after three attempts and never acts on the account by itself", async () => {
    const admin = await administrator(), { s, id } = await pair();
    for (const t of ["my number is 0712345678", "add me on telegram", "ana@gmail.com"]) await refuses(sendMessage(s, id, t), "contact_sharing");
    await refuses(sendMessage(s, id, "ana@gmail.com"), "contact_sharing"); // the same text again is the same attempt
    expect(await strikes(s.id)).toBe(3);
    const told = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, admin.id), eq(schema.notifications.href, "/admin/moderation")));
    expect(told.length).toBeGreaterThan(0);
    expect((await actorOf(s)).status).toBe("active");
    expect(await moderationOf(admin, s.id)).toHaveLength(3);
  });
  it("lets the person object once, and delivers the message when they were right", async () => {
    const admin = await administrator(), { s, m, id } = await pair();
    await refuses(sendMessage(s, id, "The old phone number of the shop was 0712345678"), "contact_sharing");
    const [e] = await myModeration(s);
    await refuses(appealModeration(m, e.id, "Not mine to appeal"), "not_found");
    await appealModeration(s, e.id, "This number has not existed for years.");
    await refuses(appealModeration(s, e.id, "Once more, please."), "not_found");
    await refuses(decideModeration(s, e.id, "overturn"), "forbidden");
    await refuses(listModeration(m, "appeals"), "forbidden");
    await refuses(decideModeration(admin, e.id, "confirm"), "reason_required");
    await decideModeration(admin, e.id, "overturn", "You are right.");
    expect((await getConversation(m, id)).messages.map((x) => x.body)).toEqual(["The old phone number of the shop was 0712345678"]);
    expect(await strikes(s.id)).toBe(0);
    await refuses(decideModeration(admin, e.id, "confirm", "again"), "not_found");
  });
  it("gives the person their own records and erases them with the account", async () => {
    const { s, id } = await pair();
    await refuses(sendMessage(s, id, "ana@gmail.com"), "contact_sharing");
    expect((await exportData(s)).contactChecks).toHaveLength(1);
    await eraseUser(s.id);
    expect(await db.select().from(schema.moderationEvents).where(eq(schema.moderationEvents.userId, s.id))).toHaveLength(0);
  });
});

describe("message state, live news and files", () => {
  it("goes from sent to delivered to read", async () => {
    const { s, m, id } = await pair();
    const msg = await sendMessage(s, id, "Hello");
    const state = async () => (await getConversation(s, id)).seen!;
    expect((await state()).delivered).toBeNull();
    await markDelivered(m.id);
    expect((await state()).delivered! >= msg.createdAt).toBe(true);
    expect((await state()).read).toBeNull();
    await markConversationRead(m, id);
    expect((await state()).read! >= msg.createdAt).toBe(true);
  });
  it("tells the two people, and only them, that something is new", async () => {
    const { s, m, id } = await pair(), stranger = await person();
    const seen: string[] = [];
    const off = await Promise.all([s, m, stranger].map((x) => subscribe(x.id, () => seen.push(x.id))));
    await sendMessage(s, id, "Hello");
    await expect.poll(() => new Set(seen), { timeout: 3000 }).toEqual(new Set([s.id, m.id]));
    off.forEach((f) => f());
  });
  it("allows files only between people with an accepted session, and only they can open them", async () => {
    const { s, m, id } = await pair(), stranger = await person(), admin = await administrator();
    await refuses(sendMessage(s, id, "My plan", pdf()), "attachments_closed");
    await booked(s, m, "accepted");
    const msg = await sendMessage(s, id, "My plan", pdf());
    const f = msg.fileId!;
    expect((await readFileFor(m, f)).file.originalName).toBe("document.pdf");
    await refuses(readFileFor(stranger, f), "not_found");
    await refuses(readFileFor(null, f), "not_found");
    await refuses(readFileFor(admin, f), "not_found");
    await createReport(m, { targetType: "message", targetId: msg.id, reason: "spam" });
    expect((await readFileFor(admin, f)).file.originalName).toBe("document.pdf");
  });
});

describe("commission", () => {
  afterAll(async () => { await db.delete(schema.commissionRates); });
  it("is changed by an administrator only, for new bookings only", async () => {
    const s = await person(), m = await mentor({ price: 10_000 }), admin = await administrator();
    const before = await booked(s, m, "requested");
    await refuses(setCommission(m, 0, "free for me"), "forbidden");
    await refuses(setCommission(admin, 6000, "too much"), "invalid_input");
    await refuses(setCommission(admin, 1000, " "), "reason_required");
    await setCommission(admin, 1000, "Launch offer");
    await refuses(setCommission(admin, 1000, "again"), "nothing_changed");
    expect(await currentCommissionBps()).toBe(1000);
    const after = await booked(s, m, "requested", 1);
    expect(before).toMatchObject({ feeBps: 1500, feeMinor: 1500 });
    expect(after).toMatchObject({ feeBps: 1000, feeMinor: 1000 });
    expect(await bookingRow(before.id)).toMatchObject({ feeBps: 1500, feeMinor: 1500 });
    expect((await commissionHistory(admin))[0].c).toMatchObject({ bps: 1000, reason: "Launch offer", setBy: admin.id });
  });
});

describe("money", () => {
  const sumUp = async (id: string) => (await mentorBalances(id))[0];
  it("adds up: gross = commission + net, and net is in exactly one place", async () => {
    const m = await mentor();
    const one = await booked(await person(), m), two = await booked(await person(), m, "confirmed", 1);
    await shift(two.id, 24 * 30);
    await completeBooking(m, two.id);
    const x = await sumUp(m.id);
    expect(x).toMatchObject({ gross: 20_000, fees: 3000, net: 17_000, pending: 8500, onHold: 8500, available: 0 });
    expect(x.pending + x.onHold + x.disputed + x.available + x.inPayout + x.paidOut).toBe(x.net);
    expect(await mentorSessionCounts(m.id)).toEqual({ completed: 1, upcoming: 1 });
    expect(one.feeMinor + 8500).toBe(one.priceMinor);
  });
  it("leaves the mentor their share when a seeker cancels too late, and nothing after a refund", async () => {
    const m = await mentor(), s = await person(), late = await booked(s, m), early = await booked(s, m, "confirmed", 1);
    const close = new Date(Date.now() + 3 * 3_600_000);
    await db.update(schema.bookings).set({ startsAt: close, endsAt: new Date(close.getTime() + 3_600_000) }).where(eq(schema.bookings.id, late.id));
    expect(await cancelBooking(s, late.id, "I am ill")).toEqual({ refund: false });
    expect(await cancelBooking(s, early.id, "Plans changed")).toEqual({ refund: true });
    expect(await sumUp(m.id)).toMatchObject({ gross: 10_000, net: 8500, onHold: 8500 });
  });
  it("refunds by an administrator only, and never money that is already in a payout", async () => {
    const m = await mentor(), admin = await administrator(), s = await person();
    const a = await booked(s, m), b = await booked(s, m, "confirmed", 1);
    for (const x of [a, b]) { await shift(x.id, 24 * 30); await completeBooking(m, x.id); }
    await refuses(adminRefund(m, a.id, "mine"), "forbidden");
    await adminRefund(admin, a.id, "The mentor was ill and agreed.");
    expect(await bookingRow(a.id)).toMatchObject({ status: "refunded", paymentStatus: "refunded" });
    await db.update(schema.earnings).set({ releaseAt: new Date(0) }).where(eq(schema.earnings.bookingId, b.id));
    await savePayoutDetails(m, { method: "mobile_money", details: "Orange 0700000000 A. Mentor" });
    await requestPayout(m, "XOF");
    await refuses(adminRefund(admin, b.id, "Too late for this."), "already_paid_out");
  });
  it("marks a payout as paid only on confirmation, by a person or the payment company, and once", async () => {
    const m = await mentor(), admin = await administrator(), b = await booked(await person(), m), ref = `TR-${randomUUID()}`;
    await shift(b.id, 24 * 30);
    await completeBooking(m, b.id);
    await db.update(schema.earnings).set({ releaseAt: new Date(0) }).where(eq(schema.earnings.bookingId, b.id));
    await savePayoutDetails(m, { method: "bank", details: "IBAN FR76 0000" });
    await requestPayout(m, "XOF");
    const [p] = await mentorPayouts(m.id);
    await refuses(updatePayout(m, p.id, "paid", { reference: ref, confirmed: true }), "forbidden");
    await updatePayout(admin, p.id, "processing", { reference: ref });
    expect(await sumUp(m.id)).toMatchObject({ inPayout: 8500, paidOut: 0 });
    await applyPayoutWebhook("paystack", { reference: ref, status: "paid" });
    await applyPayoutWebhook("paystack", { reference: ref, status: "paid" });
    expect(await sumUp(m.id)).toMatchObject({ inPayout: 0, paidOut: 8500 });
    expect((await mentorPayouts(m.id))[0]).toMatchObject({ status: "paid", confirmedVia: "provider" });
    const lines = await db.select().from(schema.transactions).where(eq(schema.transactions.mentorId, m.id));
    expect(lines.map((l) => l.kind).sort()).toEqual(["payment", "payout"]);
    // The bank sends it back: the mentor can ask again.
    await applyPayoutWebhook("paystack", { reference: ref, status: "failed" });
    expect(await sumUp(m.id)).toMatchObject({ available: 8500, paidOut: 0 });
  });
  it("handles the same message from the payment company once, and tries a failed one again", async () => {
    const digest = randomUUID(), a = await beginWebhook("paystack", digest, "charge.success");
    expect(a.done).toBe(false);
    await endWebhook(a.id, false);
    const again = await beginWebhook("paystack", digest, "charge.success");
    expect(again).toEqual({ id: a.id, done: false });
    await endWebhook(a.id, true);
    expect((await beginWebhook("paystack", digest, "charge.success")).done).toBe(true);
  });
  it("keeps the money book unchangeable and notices a difference", async () => {
    const admin = await administrator(), s = await person(), b = await booked(s, await mentor());
    await refuses(reconcile(s), "forbidden");
    const [line] = await db.select().from(schema.transactions).where(eq(schema.transactions.bookingId, b.id)).orderBy(desc(schema.transactions.createdAt));
    await expect(db.update(schema.transactions).set({ amountMinor: 1 }).where(eq(schema.transactions.id, line.id))).rejects.toThrow();
    await expect(db.delete(schema.transactions).where(eq(schema.transactions.id, line.id))).rejects.toThrow();
    const n = async () => (await reconcile(admin)).problems.find((p) => p.check === "earningDiffers")?.n ?? 0;
    const was = await n();
    await db.update(schema.earnings).set({ grossMinor: 9999, netMinor: 8499 }).where(eq(schema.earnings.bookingId, b.id));
    expect(await n()).toBe(was + 1);
    await db.update(schema.earnings).set({ grossMinor: 10_000, netMinor: 8500 }).where(eq(schema.earnings.bookingId, b.id));
    expect((await reconcile(admin)).totals.find((t) => t.currency === "XOF")!.received).toBeGreaterThanOrEqual(10_000);
  });
  it("notices a mentor who was paid more than they earned", async () => {
    const admin = await administrator(), m = await mentor();
    await db.insert(schema.transactions).values({ kind: "payout", sourceId: randomUUID(), mentorId: m.id, amountMinor: -500, commissionMinor: 0, mentorMinor: -500, currency: "XOF", provider: "operator", isTest: true });
    expect((await reconcile(admin)).problems.find((p) => p.check === "paidTooMuch")).toMatchObject({ refs: [m.displayName] });
  });
  it("holds the earning during a dispute", async () => {
    const s = await person(), m = await mentor(), b = await booked(s, m);
    await shift(b.id, 24 * 30);
    await completeBooking(m, b.id);
    await openDispute(s, b.id, "The session ended after ten minutes.");
    expect(await sumUp(m.id)).toMatchObject({ disputed: 8500, onHold: 0, available: 0 });
  });
});

describe("search by free time", () => {
  it("finds only mentors who can really be booked", async () => {
    const word = `zz${randomUUID().slice(0, 8)}`, free = await mentor({ skills: [word] }), away = await mentor({ skills: [word] }), one = await mentor({ skills: [word] });
    for (let i = 0; i < 6; i++) await addDayOff(away, new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10));
    const day = ((new Date(Date.now() + 2 * 86_400_000).getUTCDay() + 6) % 7) + 1;
    await setAvailability(one, [{ weekday: day, start: "08:00", end: "10:00" }]);
    const ids = async (x: object) => (await searchMentors({ q: word, ...x })).mentors.map((m) => m.id).sort();
    expect(await ids({})).toHaveLength(3);
    expect(await ids({ withinDays: 3 })).toEqual([free.id, one.id].sort());
    expect(await ids({ weekday: (day % 7) + 1 })).toEqual([free.id, away.id].sort());
  });
});

describe("the video room", () => {
  const was = { ...env() };
  const on = () => Object.assign(env(), { MEETING_PROVIDER: "livekit", LIVEKIT_URL: "ws://127.0.0.1:9", LIVEKIT_API_KEY: "key", LIVEKIT_API_SECRET: "a-secret-that-is-long-enough-for-tests" });
  afterAll(() => { Object.assign(env(), was); });
  it("lets in the two people of a confirmed session, around its time, and nobody else", async () => {
    const s = await person("Awa"), m = await mentor(), b = await booked(s, m), stranger = await person(), admin = await administrator();
    await refuses(enterRoom(s, b.id), "not_found"); // rooms are switched off
    on();
    await refuses(enterRoom(s, b.id), "room_closed");
    await db.update(schema.bookings).set({ startsAt: new Date(Date.now() + 10 * 60_000), endsAt: new Date(Date.now() + 70 * 60_000) }).where(eq(schema.bookings.id, b.id));
    const pass = await enterRoom(s, b.id);
    const claims = JSON.parse(Buffer.from(pass.token.split(".")[1], "base64url").toString());
    expect(claims).toMatchObject({ sub: s.id, name: "Awa", video: { room: `booking-${b.id}`, roomJoin: true, canPublishData: false } });
    expect(claims.exp - claims.nbf).toBeLessThanOrEqual(620);
    await enterRoom(m, b.id);
    await refuses(enterRoom(stranger, b.id), "not_found");
    await refuses(enterRoom(admin, b.id), "not_found");
    const seats = await db.select().from(schema.bookingParticipants).where(eq(schema.bookingParticipants.bookingId, b.id));
    expect(seats.every((x) => x.firstJoinedAt)).toBe(true);
    await refuses(setMeetingUrl(m, b.id, "https://meet.google.com/abc"), "invalid_transition");
    const unpaid = await booked(s, m, "accepted", 2);
    await refuses(enterRoom(s, unpaid.id), "room_closed");
    Object.assign(env(), was);
  });
  it("accepts only known meeting services for a mentor's own link", async () => {
    for (const ok of ["https://meet.google.com/a", "https://us02web.zoom.us/j/1", "https://teams.live.com/meet/1"]) expect(isMeetingUrl(ok), ok).toBe(true);
    for (const no of ["https://wa.me/225", "http://zoom.us/j/1", "https://zoom.us.evil.com/", "https://evilzoom.us", "nonsense"]) expect(isMeetingUrl(no), no).toBe(false);
  });
});
