import { env } from "@/lib/env";

/** A badly configured server stops at once, with the reason, instead of failing later in front of a visitor. */
try { env(); } catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
