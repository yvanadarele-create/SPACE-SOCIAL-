import "./env";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { audit } from "../src/server/audit";

/**
 * For hosts without a command line. At each release, the existing account named by FIRST_ADMIN_EMAIL becomes an
 * administrator, but only while the site has none. Never stops a release.
 */
async function main() {
  const email = process.env.FIRST_ADMIN_EMAIL?.trim().toLowerCase();
  if (!email) return;
  const [known] = await db.select({ id: schema.userRoles.userId }).from(schema.userRoles).where(eq(schema.userRoles.role, "admin")).limit(1);
  if (known) return console.log("FIRST_ADMIN_EMAIL is ignored: the site already has an administrator.");
  const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (!u) return console.log("FIRST_ADMIN_EMAIL is set, but that account does not exist yet. Create it on the website, then release again.");
  await db.insert(schema.userRoles).values({ userId: u.id, role: "admin" }).onConflictDoNothing();
  await audit("role.admin_granted", { targetType: "user", targetId: u.id, metadata: { via: "first release" } });
  console.log("The first administrator is in place.");
}
main().catch((e) => console.error(e instanceof Error ? e.message : e)).finally(() => pool().end());
