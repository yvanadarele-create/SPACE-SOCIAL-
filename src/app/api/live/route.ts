import { subscribe } from "@/server/live";
import { log } from "@/server/log";
import { markDelivered } from "@/server/services/messaging";
import { getActor } from "@/server/session";

export const dynamic = "force-dynamic";
/** How long one connection stays open. The browser then opens a new one, and the session is checked again. */
const LIFETIME = 4 * 60_000;
/** In seconds, and only read by Vercel: must be longer than the lifetime above. */
export const maxDuration = 300;

/** One quiet connection for each open page. It says "changed" and nothing else. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor) return new Response(null, { status: 401 });
  const enc = new TextEncoder();
  const arrived = () => markDelivered(actor.id).catch((e) => log.error("live.delivered_failed", e));
  let stop = () => {};
  const body = new ReadableStream({
    async start(out) {
      let open = true;
      const send = (s: string) => { if (open) try { out.enqueue(enc.encode(s)); } catch { stop(); } };
      const beat = setInterval(() => send(": here\n\n"), 25_000), end = setTimeout(() => stop(), LIFETIME);
      let leave = () => {};
      stop = () => { if (!open) return; open = false; clearInterval(beat); clearTimeout(end); leave(); try { out.close(); } catch { /* already closed by the browser */ } };
      req.signal.addEventListener("abort", () => stop());
      leave = await subscribe(actor.id, () => { send("data: changed\n\n"); void arrived(); });
      if (!open) leave();
      void arrived();
      send("retry: 2000\nevent: ready\ndata: 1\n\n");
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}
