import "./env";
// Migrations change the schema, which should not go through a connection pooler.
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/db";

async function main() {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Database is up to date.");
  await pool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
