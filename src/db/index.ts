import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

type DB = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Executor = DB | Tx;

const store = globalThis as unknown as { __pool?: Pool; __db?: DB };

export function pool(): Pool {
  if (store.__pool) return store.__pool;
  store.__pool = new Pool({
    connectionString: env().DATABASE_URL,
    max: 10,
    ssl: env().DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  });
  // An idle connection that the database closes must not stop the server.
  store.__pool.on("error", (e) => console.error(JSON.stringify({ level: "error", event: "database.idle_connection", message: e.message })));
  // Vercel pauses an idle server: this closes its connections first.
  if (process.env.VERCEL) attachDatabasePool(store.__pool);
  return store.__pool;
}

/** Created on first use, so a build needs no database. */
export const db = new Proxy({} as DB, {
  get(_t, prop) {
    store.__db ??= drizzle(pool(), { schema });
    const value = Reflect.get(store.__db, prop);
    return typeof value === "function" ? value.bind(store.__db) : value;
  },
});

export { schema };
