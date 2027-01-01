import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { discoveryAssistant, onboardingAssistant, supportAssistant } from "@/server/ai/agents";
import { redact } from "@/server/ai/provider";
import { assessText } from "@/server/ai/safety";
import { getMentorWorkspace } from "@/server/services/mentors";
import { openConversation, sendMessage } from "@/server/services/messaging";
import { LEGAL } from "@/lib/legal";
import { actorOf, mentor, person } from "./helpers";

describe("discovery", () => {
  it("recognises the need in both languages and recommends a fitting, listed mentor", async () => {
    const m = await mentor({ name: "Solar Expert", category: "construction", skills: ["Solar panels"], languages: ["fr"] });
    for (const q of ["I want to build a house with solar power", "Je veux construire une maison avec des panneaux solaires, en français"]) {
      const a = await discoveryAssistant(null, q);
      expect(a.categories.map((c) => c.slug)).toContain("construction");
      expect(a.results.map((r) => r.mentor.id)).toContain(m.id);
      expect(a.results[0].reasons.length).toBeGreaterThan(0);
      expect(a.provider).toBe("rules");
    }
  });
  it("returns only what our records hold, and nothing private", async () => {
    const m = await mentor({ name: "Plain Person", category: "travel", skills: ["Relocation"] });
    const a = await discoveryAssistant(null, "moving abroad relocation"), hit = a.results.find((r) => r.mentor.id === m.id)!;
    expect(hit.mentor.verified).toBe(false);
    expect(hit.mentor.skills).toEqual(["Relocation"]);
    expect(JSON.stringify(a)).not.toMatch(/@example\.test|meet\.example\.com|payout/i);
  });
  it("says so when nobody fits instead of inventing a mentor", async () => {
    expect((await discoveryAssistant(null, "xylophone quasar zzz")).results).toEqual([]);
  });
});
describe("profile help", () => {
  it("drafts only from the mentor's own facts", async () => {
    const m = await mentor({ name: "Draft Person" }), before = await getMentorWorkspace(m.id), a = await onboardingAssistant(m);
    expect(a.draft ?? "").not.toMatch(/certified|award|expert|PhD|diploma/i);
    expect((await getMentorWorkspace(m.id))!.profile.bio).toBe(before!.profile.bio);
  });
});
describe("support", () => {
  it("answers from the help articles", async () => {
    const a = await supportAssistant(null, "How do I cancel a session?", "en");
    expect(a.articles.length).toBeGreaterThan(0);
    expect(a.escalate).toBe(false);
  });
  it("passes safety, money and unknown questions to a person", async () => {
    for (const q of ["Someone threatened me", "I was scammed and want my money back", "purple giraffes?"]) expect((await supportAssistant(null, q, "en")).escalate, q).toBe(true);
  });
});
describe("safety check", () => {
  it("flags risk and leaves ordinary talk alone", () => {
    expect(assessText("I will kill you")?.severity).toBe(3);
    expect(assessText("Envoie ton code PIN stp")?.reason).toBe("fraud");
    for (const ok of ["My plan is to kill the project next week", "The price of the course is 50 dollars", "Merci pour la séance d’hier"]) expect(assessText(ok), ok).toBeNull();
  });
  it("asks a person to look and never acts on the account", async () => {
    const s = await person(), m = await mentor(), id = await openConversation(s, m.id);
    await sendMessage(s, id, "Give me your card number and the code PIN, I will check it");
    const r = await db.select().from(schema.reports).where(eq(schema.reports.targetUserId, s.id));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ automated: true, status: "open", reporterId: null });
    expect((await actorOf(s)).status).toBe("active");
  });
});
describe("outside providers", () => {
  it("removes contact details before anything is sent", () => {
    expect(redact("write to a.b@c.com or +225 07 00 00 00 00, see https://x.y/z")).not.toMatch(/c\.com|07 00|x\.y/);
  });
  it("sends nothing outside with the built-in rules", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    await discoveryAssistant(await person(), "career change");
    expect(f).not.toHaveBeenCalled();
    f.mockRestore();
  });
});
describe("texts", () => {
  const flat = (o: object, p = ""): Record<string, string> => Object.entries(o).reduce((a, [k, v]) => ({ ...a, ...(typeof v === "string" ? { [p + k]: v } : flat(v, `${p}${k}.`)) }), {});
  const en = flat(JSON.parse(readFileSync("messages/en.json", "utf8"))), fr = flat(JSON.parse(readFileSync("messages/fr.json", "utf8")));
  it("has the same keys and values to fill in, in both languages", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const names = (s: string) => [...new Set([...s.matchAll(/\{(\w+)/g)].map((m) => m[1]))].filter((x) => en && !/^\d/.test(x)).sort();
    for (const k of Object.keys(en)) if (!en[k].includes("plural")) expect(names(fr[k]), k).toEqual(names(en[k]));
  });
  it("labels every automated answer as software, in both languages", () => {
    expect(en["ai.notHuman"]).toMatch(/software/); expect(fr["ai.notHuman"]).toMatch(/logiciel/);
  });
  it("has all legal pages in both languages", () => {
    for (const l of ["en", "fr"]) expect(readdirSync(`content/legal/${l}`).sort()).toEqual(LEGAL.map((s) => `${s}.md`).sort());
  });
});
