import "./env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/db";

async function main() {
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Database is up to date.");
  await pool().end();
}
main().catch((e) => { console.error(e); process.exit(1); });
