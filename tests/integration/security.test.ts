import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { db, schema } from "@/db";
import { providerById } from "@/server/adapters/payments";
import { auth } from "@/server/auth";
import { formToObject } from "@/server/action";
import { rateLimit } from "@/server/rate-limit";
import * as admin from "@/server/services/admin";
import { blockUser } from "@/server/services/blocks";
import { cancelBooking, completeBooking, getBooking, requestBooking, respondToBooking } from "@/server/services/bookings";
import { readFileFor, storeUpload } from "@/server/services/files";
import { addExperience, getMentorWorkspace, publishProfile, removeExperience } from "@/server/services/mentors";
import { getConversation, openConversation, sendMessage } from "@/server/services/messaging";
import { adminRefund, applyPaymentState, getTestPayment, simulateTestPayment, startCheckout, updatePayout } from "@/server/services/payments";
import { decideModeration, listModeration, moderationOf } from "@/server/services/moderation";
import { commissionHistory, setCommission } from "@/server/services/commission";
import { reconcile } from "@/server/services/reconcile";
import { createReport, leaveReview } from "@/server/services/trust";
import { actorOf, administrator, booked, bookingRow, mentor, PASSWORD, person, refuses, slotAfter } from "./helpers";

describe("role escalation and the admin area", () => {
  it("refuses every admin function to seekers and mentors", async () => {
    const m = await mentor(), id = m.id;
    const calls = [
      admin.overview(m), admin.listUsers(m, {}), admin.getUser(m, id), admin.setUserStatus(m, id, "suspended", "x"), admin.listApplications(m), admin.decideApplication(m, id, true), admin.listVerification(m), admin.decideVerification(m, id, true),
      admin.listReports(m), admin.resolveReport(m, id, "resolved", "x"), admin.listDisputes(m), admin.listAllBookings(m), admin.listTransactions(m), admin.listCategories(m), admin.saveCategory(m, { name: { en: "x" }, description: {}, keywords: [], sortOrder: 0, active: true }),
      admin.listPrivacy(m), admin.listTickets(m), admin.answerTicket(m, id, "x"), admin.listAudit(m), updatePayout(m, id, "paid", { reference: "x", confirmed: true }),
      listModeration(m, "appeals"), decideModeration(m, id, "confirm", "x"), moderationOf(m, id), setCommission(m, 1000, "x"), commissionHistory(m), reconcile(m), adminRefund(m, id, "x"),
    ];
    for (const c of calls) await refuses(c as Promise<unknown>, "forbidden");
  });
  it("does not let a seeker act as a mentor", async () => {
    const s = await person();
    await refuses(addExperience(s, { kind: "experience", title: "Fake" }), "forbidden");
    await refuses(publishProfile(s), "forbidden");
  });
  it("ignores a role sent at sign-up", async () => {
    const r = await auth().api.signUpEmail({ body: { email: `x${Date.now()}@example.test`, name: "X", password: PASSWORD, role: "admin", status: "active", emailVerified: true } as never });
    const a = await actorOf(r.user);
    expect(a.roles).toEqual(["seeker"]);
    expect(a.emailVerified).toBe(false);
  });
  it("does not let an administrator suspend themselves or another administrator", async () => {
    const a = await administrator(), b = await administrator();
    await refuses(admin.setUserStatus(a, a.id, "suspended", "test"), "forbidden");
    await refuses(admin.setUserStatus(a, b.id, "suspended", "test"), "forbidden");
  });
});

describe("other people's things", () => {
  it("keeps a booking between its two people", async () => {
    const s = await person(), m = await mentor(), stranger = await mentor(), b = await booked(s, m, "requested");
    await refuses(getBooking(stranger, b.id), "not_found");
    await refuses(respondToBooking(stranger, b.id, true), "not_found");
    await refuses(respondToBooking(await actorOf(s), b.id, true), "forbidden");
    await refuses(cancelBooking(stranger, b.id, "not mine"), "not_found");
    await refuses(completeBooking(stranger, b.id), "not_found");
    await refuses(leaveReview(stranger, { bookingId: b.id, rating: 1, comment: "I was never there." }), "not_found");
  });
  it("keeps a conversation between its two people, administrators included", async () => {
    const s = await person(), m = await mentor(), id = await openConversation(s, m.id);
    await sendMessage(s, id, "secret");
    for (const x of [await person(), await administrator()]) {
      await refuses(getConversation(x, id), "not_found");
      await refuses(sendMessage(x, id, "let me in"), "not_found");
    }
  });
  it("does not edit another mentor's profile", async () => {
    const a = await mentor(), b = await mentor(), rec = (await getMentorWorkspace(a.id))!.records[0];
    await refuses(removeExperience(b, rec.id), "not_found");
  });
  it("shows evidence only to its owner and administrators", async () => {
    const m = await mentor(), f = await storeUpload(m, new File(["%PDF-1.4 x"], "a.pdf"), "evidence");
    await refuses(readFileFor(null, f.id), "not_found");
    await refuses(readFileFor(await person(), f.id), "not_found");
    expect((await readFileFor(m, f.id)).body.length).toBeGreaterThan(0);
    expect((await readFileFor(await administrator(), f.id)).file.id).toBe(f.id);
  });
  it("lets an administrator see a message only when it was reported", async () => {
    const s = await person(), m = await mentor(), a = await administrator(), id = await openConversation(s, m.id);
    await sendMessage(s, id, "ordinary words nobody reported");
    const bad = await sendMessage(s, id, "rude words that were reported");
    await createReport(m, { targetType: "message", targetId: bad.id, reason: "harassment" });
    const seen = JSON.stringify((await admin.listReports(a)).rows.filter((r) => r.r.targetUserId === s.id));
    expect(seen).toContain("rude words");
    expect(seen).not.toContain("ordinary words");
    await refuses(createReport(await person(), { targetType: "message", targetId: bad.id, reason: "harassment" }), "not_found");
  });
});

describe("payment manipulation", () => {
  it("takes the price from the mentor's profile, whatever the browser sends", async () => {
    const s = await person(), m = await mentor({ price: 50_000 });
    const b = await requestBooking(s, { mentorId: m.id, startsAt: await slotAfter(m.id), description: "Trying to pay less than asked.", priceMinor: 1, feeMinor: 0 } as never);
    expect(b.priceMinor).toBe(50_000);
  });
  it("does not confirm a wrong amount or currency", async () => {
    const s = await person(), b = await booked(s, await mentor(), "accepted"), ref = (await startCheckout(s, b.id)).split("/").pop()!;
    await applyPaymentState("test", ref, { status: "succeeded", amountMinor: 1, currency: "XOF" }).catch(() => {});
    await applyPaymentState("test", ref, { status: "succeeded", amountMinor: 10_000, currency: "USD" }).catch(() => {});
    expect((await bookingRow(b.id)).status).toBe("awaiting_payment");
  });
  it("handles the same confirmation twice without harm", async () => {
    const s = await person(), b = await booked(s, await mentor(), "accepted"), ref = (await startCheckout(s, b.id)).split("/").pop()!, state = { status: "succeeded" as const, amountMinor: 10_000, currency: "XOF" };
    await Promise.all([applyPaymentState("test", ref, state), applyPaymentState("test", ref, state)]);
    const ev = await db.select().from(schema.bookingEvents).where(eq(schema.bookingEvents.bookingId, b.id));
    expect(ev.filter((e) => e.event === "confirmed")).toHaveLength(1);
  });
  it("does not let anyone pay or confirm for someone else", async () => {
    const s = await person(), m = await mentor(), b = await booked(s, m, "accepted"), ref = (await startCheckout(s, b.id)).split("/").pop()!;
    await refuses(startCheckout(await person(), b.id), "not_found");
    await refuses(getTestPayment(m, ref), "not_found");
    await refuses(simulateTestPayment(m, ref, "succeeded"), "not_found");
  });
  it("accepts only webhooks with a fresh, correct signature", () => {
    for (const [id, algo, secret, header, body] of [
      ["stripe", "sha256", "stripe-test-secret", "stripe-signature", { type: "checkout.session.completed", data: { object: { id: "cs_1" } } }],
      ["paystack", "sha512", "paystack-test-secret", "paystack-signature", { event: "charge.success", data: { reference: "cs_1" } }],
    ] as const) {
      const raw = JSON.stringify(body), now = Math.floor(Date.now() / 1000);
      const sign = (t: number, text = raw) => `t=${t},v1=${id === "paystack" ? "k1:" : ""}${createHmac(algo, secret).update(`${t}.${text}`).digest("hex")}`;
      const parse = (h: string, text = raw) => providerById(id)!.parseWebhook(text, new Headers({ [header]: h }));
      expect(parse(sign(now))).toMatchObject({ kind: "payment", providerRef: "cs_1" });
      expect(() => parse(sign(now), raw.replace("cs_1", "cs_2"))).toThrow();
      expect(() => parse(sign(now - 3600))).toThrow();
      expect(() => parse("")).toThrow();
    }
  });
});

describe("uploads", () => {
  it("refuses files that are not what they claim", async () => {
    const m = await mentor(), up = (body: BlobPart, name: string, type: string, p: "avatar" | "evidence" = "avatar") => storeUpload(m, new File([body], name, { type }), p);
    await refuses(up("<script>alert(1)</script>", "me.png", "image/png"), "file_type");
    await refuses(up('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', "me.svg", "image/svg+xml"), "file_type");
    await refuses(up("MZ program", "proof.pdf", "application/pdf", "evidence"), "file_type");
    await refuses(up(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.from("<script>")]), "me.png", "image/png"), "file_type");
    await refuses(up(new Uint8Array(6 * 1024 * 1024), "big.png", "image/png"), "file_size");
  });
  it("re-draws pictures and removes hidden data", async () => {
    const jpg = await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).withExif({ IFD0: { Artist: "SecretLocation" } }).jpeg().toBuffer();
    const s = await person(), f = await storeUpload(s, new File([new Uint8Array(jpg)], "../../etc/me.jpg"), "avatar"), { body } = await readFileFor(s, f.id);
    expect(f.mimeType).toBe("image/webp");
    expect(f.originalName).not.toContain("/");
    expect(Buffer.from(body).includes("SecretLocation")).toBe(false);
  });
});

describe("accounts and abuse", () => {
  it("signs a suspended person out and keeps them out", async () => {
    const s = await person(), a = await administrator();
    await auth().api.signInEmail({ body: { email: s.email, password: PASSWORD } });
    await admin.setUserStatus(a, s.id, "suspended", "Repeated scams");
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.userId, s.id))).toHaveLength(0);
    await expect(auth().api.signInEmail({ body: { email: s.email, password: PASSWORD } })).rejects.toThrow();
  });
  it("stops a restricted person from reaching others", async () => {
    const s = await person(), m = await mentor();
    await admin.setUserStatus(await administrator(), s.id, "restricted", "Under review");
    await refuses(openConversation(await actorOf(s), m.id), "account_restricted");
  });
  it("applies a block in both directions", async () => {
    const s = await person(), m = await mentor(), id = await openConversation(s, m.id);
    await blockUser(m, s.id);
    await refuses(sendMessage(s, id, "hello?"), "blocked");
    await refuses(sendMessage(m, id, "hello?"), "blocked");
    await refuses(requestBooking(s, { mentorId: m.id, startsAt: await slotAfter(m.id), description: "Booking after being blocked." }), "blocked");
  });
  it("counts requests and then refuses them", async () => {
    const key = `test:${Date.now()}`;
    for (let i = 0; i < 3; i++) await rateLimit(key, 3, 60);
    await refuses(rateLimit(key, 3, 60), "rate_limited");
  });
  it("stores passwords only as hashes", async () => {
    const s = await person(), [a] = await db.select().from(schema.accounts).where(eq(schema.accounts.userId, s.id));
    expect(a.password).not.toContain(PASSWORD);
    expect(a.password!.length).toBeGreaterThan(40);
  });
  it("ends every session when the password is reset", async () => {
    const s = await person();
    await auth().api.signInEmail({ body: { email: s.email, password: PASSWORD } });
    await auth().api.requestPasswordReset({ body: { email: s.email } });
    const [v] = (await db.select().from(schema.verifications)).filter((x) => x.value === s.id);
    await auth().api.resetPassword({ body: { token: v.identifier.replace("reset-password:", ""), newPassword: "another good password" } });
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.userId, s.id))).toHaveLength(0);
  });
  it("reads forms safely", () => {
    const fd = new FormData();
    fd.append("a", " x "); fd.append("b", ""); fd.append("c[]", "1"); fd.append("$ACTION_ID", "z");
    expect(formToObject(fd)).toEqual({ a: "x", b: undefined, c: ["1"] });
  });
  it("keeps secrets out of code sent to the browser", () => {
    expect(readFileSync(".gitignore", "utf8")).toMatch(/^\.env/m);
    expect(readFileSync(".env.example", "utf8")).not.toMatch(/(SECRET|KEY)=\S+/);
  });
});
