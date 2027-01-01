import { Client, type Notification } from "pg";
import { pool } from "@/db";
import { env } from "@/lib/env";
import { log } from "./log";

/**
 * Tells open pages that something changed, within a fraction of a second. It only carries "look again", never content:
 * the page then reads what it may see through the usual checks. PostgreSQL passes the word between several servers.
 */
const CHANNEL = "space_live";
type Listener = () => void;
type Live = { users: Map<string, Set<Listener>>; client: Promise<void> | null; close?: () => void };
const store = globalThis as unknown as { __live?: Live };
const live: Live = (store.__live ??= { users: new Map(), client: null });

export async function publish(userIds: string[]) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  await pool().query("select pg_notify($1, $2)", [CHANNEL, ids.join(",")]).catch((e) => log.error("live.publish_failed", e));
}

function connect(): Promise<void> {
  const c = new Client({ connectionString: env().DATABASE_URL_UNPOOLED ?? env().DATABASE_URL, ssl: env().DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined, keepAlive: true });
  const again = () => { if (live.client === mine) { live.client = null; c.end().catch(() => {}); if (live.users.size) setTimeout(() => { live.client ??= connect(); }, 2000).unref(); } };
  c.on("error", again);
  c.on("end", again);
  c.on("notification", (m: Notification) => { for (const id of (m.payload ?? "").split(",")) live.users.get(id)?.forEach((l: Listener) => l()); });
  live.close = () => { if (live.client === mine) live.client = null; c.end().catch(() => {}); };
  const mine: Promise<void> = c.connect().then(() => c.query(`listen ${CHANNEL}`)).then(() => undefined).catch((e) => { log.error("live.connect_failed", e); again(); });
  return mine;
}
export async function subscribe(userId: string, listener: Listener): Promise<() => void> {
  const set = live.users.get(userId) ?? new Set();
  set.add(listener);
  live.users.set(userId, set);
  await (live.client ??= connect());
  return () => {
    set.delete(listener);
    if (!set.size && live.users.get(userId) === set) live.users.delete(userId);
    // Nobody is listening any more, so the database may rest. The next page opens a new connection.
    if (!live.users.size) live.close?.();
  };
}
