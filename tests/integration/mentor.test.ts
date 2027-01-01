import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { decideApplication, decideVerification, listApplications, listVerification } from "@/server/services/admin";
import { completeBooking, openDispute, resolveDispute, respondToBooking } from "@/server/services/bookings";
import { slotsForMentor } from "@/server/services/discovery";
import { storeUpload } from "@/server/services/files";
import { addDayOff, becomeMentor, getMentorWorkspace, publishProfile, removeExperience, savePayoutDetails, setAvailability, submitEvidence } from "@/server/services/mentors";
import { mentorBalances } from "@/server/services/earnings";
import { mentorPayouts, requestPayout, revealPayoutDetails, updatePayout } from "@/server/services/payments";
import { actorOf, administrator, booked, bookingRow, mentor, person, refuses, shift, slotAfter } from "./helpers";

const profile = async (id: string) => (await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, id)))[0];

describe("joining as a mentor", () => {
  it("adds the role to the same account and lists what is missing", async () => {
    const p = await person();
    await becomeMentor(p);
    const a = await actorOf(p);
    expect(a.roles.sort()).toEqual(["mentor", "seeker"]);
    await refuses(publishProfile(a), "profile_incomplete");
    expect((await getMentorWorkspace(a.id))!.missing).toContain("bio");
  });
  it("is listed only after a person approves the first application", async () => {
    const m = await mentor({ publish: false }), admin = await administrator();
    expect(await publishProfile(m)).toBe("submitted");
    expect((await profile(m.id)).published).toBe(false);
    expect((await listApplications(admin)).rows.some((x) => x.m.userId === m.id)).toBe(true);
    await refuses(decideApplication(admin, m.id, false), "reason_required");
    await decideApplication(admin, m.id, true);
    expect((await profile(m.id)).published).toBe(true);
  });
  it("hides a listed profile that no longer meets the rules", async () => {
    const m = await mentor(), w = await getMentorWorkspace(m.id);
    await removeExperience(m, w!.records[0].id);
    expect((await profile(m.id)).published).toBe(false);
  });
});

describe("evidence", () => {
  it("gives the mark only after approval, and takes it back with the item", async () => {
    const m = await mentor(), admin = await administrator(), rec = (await getMentorWorkspace(m.id))!.records[0];
    const f = await storeUpload(m, new File([Buffer.from("%PDF-1.4 test")], "proof.pdf", { type: "application/pdf" }), "evidence");
    await submitEvidence(m, { claim: "I owned a shop", experienceId: rec.id, fileId: f.id });
    expect((await profile(m.id)).verifiedAt).toBeNull();
    const req = (await listVerification(admin)).rows.find((x) => x.v.mentorId === m.id)!;
    await decideVerification(admin, req.v.id, true);
    expect((await profile(m.id)).verifiedAt).not.toBeNull();
    await removeExperience(m, rec.id);
    expect((await profile(m.id)).verifiedAt).toBeNull();
  });
});

describe("availability", () => {
  it("offers only the stated hours, without days off or booked times", async () => {
    const m = await mentor();
    await setAvailability(m, [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "10:00", end: "12:00" })));
    const before = await slotsForMentor(m.id, 7);
    expect(new Set(before.map((s) => s.getUTCHours()))).toEqual(new Set([10, 11]));
    const day = (await slotAfter(m.id)).toISOString().slice(0, 10);
    await addDayOff(m, day);
    expect((await slotsForMentor(m.id, 7)).some((s) => s.toISOString().startsWith(day))).toBe(false);
    const b = await booked(await person(), m);
    expect((await slotsForMentor(m.id, 20)).some((s) => s.getTime() === b.startsAt.getTime())).toBe(false);
  });
  it("refuses hours that overlap", async () => {
    await refuses(setAvailability(await mentor(), [{ weekday: 1, start: "09:00", end: "12:00" }, { weekday: 1, start: "11:00", end: "13:00" }]), "invalid_input");
  });
});

describe("requests, earnings and payouts", () => {
  it("declines with a reason", async () => {
    const m = await mentor(), b = await booked(await person(), m, "requested");
    await respondToBooking(m, b.id, false, "I am travelling");
    expect(await bookingRow(b.id)).toMatchObject({ status: "declined", declineReason: "I am travelling" });
  });
  it("holds earnings for 7 days, then pays out exactly once", async () => {
    const m = await mentor(), admin = await administrator(), b = await booked(await person(), m);
    await shift(b.id, 24 * 30);
    await completeBooking(m, b.id);
    expect((await mentorBalances(m.id))[0]).toMatchObject({ onHold: 8500, available: 0, fees: 1500 });
    await refuses(requestPayout(m, "XOF"), "payout_details_missing");
    await savePayoutDetails(m, { method: "mobile_money", details: "Orange 0700000000 A. Mentor" });
    await refuses(requestPayout(m, "XOF"), "nothing_to_pay");
    await db.update(schema.earnings).set({ releaseAt: new Date(Date.now() - 1000) }).where(eq(schema.earnings.bookingId, b.id));
    const both = await Promise.allSettled([requestPayout(m, "XOF"), requestPayout(m, "XOF")]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const [p] = await mentorPayouts(m.id);
    expect(p).toMatchObject({ amountMinor: 8500, status: "requested" });
    await refuses(updatePayout(admin, p.id, "paid"), "payout_unconfirmed");
    await refuses(updatePayout(admin, p.id, "paid", { reference: "TX-1" }), "payout_unconfirmed");
    await updatePayout(admin, p.id, "paid", { reference: "TX-1", confirmed: true });
    expect((await mentorBalances(m.id))[0]).toMatchObject({ available: 0, paidOut: 8500 });
  });
  it("encrypts payout details and records who looked at them", async () => {
    const m = await mentor(), admin = await administrator();
    await savePayoutDetails(m, { method: "bank", details: "IBAN FR76 0000" });
    expect((await profile(m.id)).payoutDetailsEnc).not.toContain("FR76");
    await refuses(revealPayoutDetails(m, m.id), "forbidden");
    expect((await revealPayoutDetails(admin, m.id))?.details).toBe("IBAN FR76 0000");
    const log = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.targetId, m.id));
    expect(log.some((l) => l.event === "payout.details_viewed" && l.actorId === admin.id)).toBe(true);
  });
  it("refunds a dispute decided for the seeker and removes the earnings", async () => {
    const s = await person(), m = await mentor(), admin = await administrator(), b = await booked(s, m);
    await shift(b.id, 24 * 2 + 24);
    const row = await bookingRow(b.id);
    if (row.endsAt > new Date()) await shift(b.id, 24 * 2);
    await completeBooking(m, b.id);
    await openDispute(s, b.id, "The mentor did not come to the session.");
    expect((await mentorBalances(m.id))[0]).toMatchObject({ disputed: 8500, available: 0, onHold: 0 });
    const [d] = await db.select().from(schema.disputes).where(eq(schema.disputes.bookingId, b.id));
    await refuses(resolveDispute(m, d.id, "release", "I decide"), "forbidden");
    await resolveDispute(admin, d.id, "refund", "No answer from the mentor.");
    expect(await bookingRow(b.id)).toMatchObject({ status: "refunded", paymentStatus: "refunded" });
    expect(await mentorBalances(m.id)).toEqual([]);
  });
});
