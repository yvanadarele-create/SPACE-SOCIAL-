import "./env";
import { randomBytes } from "node:crypto";
import { count, eq, inArray } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { env } from "../src/lib/env";
import { loadActor } from "../src/server/actor";
import { auth } from "../src/server/auth";
import { setupAccount } from "../src/server/services/account";
import { decideApplication } from "../src/server/services/admin";
import { addExperience, becomeMentor, publishProfile, saveMentorProfile, setAvailability } from "../src/server/services/mentors";
import { seedCategories } from "./seed-categories";

/**
 * Invented people for development and demonstrations. Every name ends in "(demo)", there are no reviews,
 * no payments and no verified marks, and the script refuses to run in production.
 */
type Demo = { name: string; slug: string; tz: string; locale: string; headline: string; bio: string; cats: string[]; skills: string[]; langs: string[]; price: number; currency: string; minutes: number; years: number; records: [("experience" | "qualification" | "achievement"), string, string, number, number?][]; days: number[]; hours: [string, string] };
const MENTORS: Demo[] = [
  { name: "Awa Traoré (demo)", slug: "awa", tz: "Africa/Bamako", locale: "fr", headline: "J’aide les petits commerces à fixer leurs prix et à garder des clients", bio: "Profil fictif de démonstration. Après quinze ans à tenir deux boulangeries, je montre aux petits commerçants comment calculer un prix juste, suivre la trésorerie chaque semaine et fidéliser les clients du quartier.", cats: ["business", "finance"], skills: ["Fixation des prix", "Trésorerie", "Vente"], langs: ["fr", "bm"], price: 15000, currency: "XOF", minutes: 60, years: 15, records: [["experience", "Gérante de deux boulangeries", "Exemple de démonstration", 2009, 2024]], days: [1, 2, 4], hours: ["09:00", "12:00"] },
  { name: "Daniel Mensah (demo)", slug: "daniel", tz: "Africa/Accra", locale: "en", headline: "House construction explained before you sign with a contractor", bio: "Invented profile for demonstration. I have managed residential building sites since 2008. I help families read a quote, plan the stages of a house, and spot the mistakes that cost the most later.", cats: ["construction"], skills: ["Site management", "Cost estimates", "Reading plans"], langs: ["en", "fr"], price: 25000, currency: "XOF", minutes: 60, years: 18, records: [["experience", "Site manager, residential buildings", "Demonstration example", 2008], ["qualification", "Diploma in civil engineering", "Demonstration example", 2004, 2007]], days: [1, 3, 5, 6], hours: ["14:00", "18:00"] },
  { name: "Sofia Almeida (demo)", slug: "sofia", tz: "Europe/Lisbon", locale: "en", headline: "From first line of code to first developer job", bio: "Invented profile for demonstration. I changed careers at 34 and now lead a small web team. I help beginners choose what to learn, build one real project and prepare for technical interviews.", cats: ["technology", "career"], skills: ["JavaScript", "Python", "Interviews", "Career change"], langs: ["en", "pt", "es"], price: 40, currency: "USD", minutes: 45, years: 9, records: [["experience", "Lead web developer", "Demonstration example", 2019], ["achievement", "Changed career from retail to software", "Demonstration example", 2016]], days: [2, 3, 4], hours: ["17:00", "20:00"] },
  { name: "Ibrahim Diallo (demo)", slug: "ibrahim", tz: "Europe/Paris", locale: "fr", headline: "Préparer un dossier de bourse clair et complet", bio: "Profil fictif de démonstration. J’ai accompagné des étudiants dans leurs candidatures pendant dix ans. Nous relisons ensemble votre lettre, votre projet d’études et la liste des pièces à fournir.", cats: ["education", "travel"], skills: ["Lettre de motivation", "Bourses", "Projet d’études"], langs: ["fr", "en"], price: 0, currency: "XOF", minutes: 30, years: 10, records: [["experience", "Conseiller d’orientation", "Exemple de démonstration", 2014, 2024]], days: [1, 2, 3, 4, 5], hours: ["18:00", "20:00"] },
  { name: "Grace Whitfield (demo)", slug: "grace", tz: "America/New_York", locale: "en", headline: "Calm, practical habits for parents of young children", bio: "Invented profile for demonstration. I ran parent groups in community centres for twelve years. We look at one real situation from your week and leave with two things to try. This is education, not therapy.", cats: ["family", "personal-development"], skills: ["Parenting", "Communication", "Routines"], langs: ["en"], price: 35, currency: "USD", minutes: 45, years: 12, records: [["experience", "Parent group facilitator", "Demonstration example", 2012, 2024]], days: [2, 4, 6], hours: ["10:00", "14:00"] },
];
async function account(email: string, name: string, password: string, locale: string, tz: string) {
  const r = await auth().api.signUpEmail({ body: { email, name, password } });
  await setupAccount(r.user.id, locale, tz);
  await db.update(schema.users).set({ emailVerified: true }).where(eq(schema.users.id, r.user.id));
  // These addresses do not exist, so nothing may ever be sent to them.
  await db.update(schema.profiles).set({ emailNotifications: false, reminderNotifications: false }).where(eq(schema.profiles.userId, r.user.id));
  return r.user.id;
}
async function main() {
  if (env().APP_ENV === "production") throw new Error("Demo data cannot be added in production.");
  const [{ n }] = await db.select({ n: count() }).from(schema.users);
  if (n > 0) throw new Error("The database already has accounts. Demo data goes into an empty database only.");
  const password = process.env.DEMO_PASSWORD || randomBytes(9).toString("base64url");
  await seedCategories();
  const cats = await db.select().from(schema.expertiseCategories);
  const adminId = await account("admin@demo.test", "Administrator (demo)", password, "en", "UTC");
  await db.insert(schema.userRoles).values({ userId: adminId, role: "admin" });
  const admin = (await loadActor(adminId))!;
  await account("seeker@demo.test", "Seeker (demo)", password, "en", "Africa/Abidjan");
  for (const m of MENTORS) {
    const id = await account(`${m.slug}@demo.test`, m.name, password, m.locale, m.tz);
    await becomeMentor((await loadActor(id))!);
    const actor = (await loadActor(id))!;
    await saveMentorProfile(actor, { headline: m.headline, bio: m.bio, categoryIds: cats.filter((c) => m.cats.includes(c.slug)).map((c) => c.id), skills: m.skills, languages: m.langs, yearsExperience: m.years, priceMinor: m.currency === "USD" ? m.price * 100 : m.price, currency: m.currency, sessionMinutes: m.minutes, minNoticeHours: 12 });
    for (const [kind, title, organization, startYear, endYear] of m.records) await addExperience(actor, { kind, title, organization, startYear, endYear });
    await setAvailability(actor, m.days.map((weekday) => ({ weekday, start: m.hours[0], end: m.hours[1] })));
    if ((await publishProfile(actor)) === "submitted") await decideApplication(admin, id, true);
  }
  await db.delete(schema.notifications).where(inArray(schema.notifications.type, ["application_approved", "admin_attention"] as never[]));
  console.log(`Demo data added. Password for every demo account: ${password}`);
  console.log(`Accounts: admin@demo.test, seeker@demo.test, ${MENTORS.map((m) => `${m.slug}@demo.test`).join(", ")}`);
  console.log("Set SHOW_DEMO_NOTICE=true so that visitors know these people are invented.");
  await pool().end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
