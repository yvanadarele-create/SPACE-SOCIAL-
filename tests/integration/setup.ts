import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";

/** Starts every run from an empty database. Refuses any database whose name does not say "test". */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://space:space@localhost:5432/space_social_test";
  if (!new URL(url).pathname.includes("test")) throw new Error("TEST_DATABASE_URL must name a database that contains \"test\".");
  const c = new Client(url);
  await c.connect();
  await c.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public");
  await migrate(drizzle(c), { migrationsFolder: "./drizzle" });
  await c.end();
}
