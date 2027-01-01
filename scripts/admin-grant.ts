import "./env";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { audit } from "../src/server/audit";

/** The only way to create an administrator. Needs access to the server, never the website. */
async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error("Usage: npm run admin:grant -- person@example.com");
  const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (!u) throw new Error("No account uses this email address. Create the account on the website first.");
  await db.insert(schema.userRoles).values({ userId: u.id, role: "admin" }).onConflictDoNothing();
  await audit("role.admin_granted", { targetType: "user", targetId: u.id, metadata: { via: "command line" } });
  console.log("This account is now an administrator.");
  await pool().end();
}
main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
