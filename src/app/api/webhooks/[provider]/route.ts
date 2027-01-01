import { createHash } from "node:crypto";
import { BadSignature, isProviderEnabled, providerById } from "@/server/adapters/payments";
import { log } from "@/server/log";
import { applyPayoutWebhook, applyRefundWebhook, beginWebhook, endWebhook, syncPayment } from "@/server/services/payments";

/** A webhook is only a hint to look. The payment's state is then read from the company's own API. */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  const provider = providerById(id);
  if (!provider || !isProviderEnabled(id)) return new Response(null, { status: 404 });
  const raw = await req.text();
  if (raw.length > 500_000) return new Response(null, { status: 413 });
  try {
    const event = provider.parseWebhook(raw, req.headers);
    if (event.kind === "ignored") return Response.json({ received: true });
    // Only signed messages get this far. The same one delivered again is answered, not acted on.
    const seen = await beginWebhook(id, createHash("sha256").update(raw).digest("hex"), event.kind);
    if (seen.done) return Response.json({ received: true, duplicate: true });
    try {
      if (event.kind === "payment") await syncPayment(id, event.providerRef);
      if (event.kind === "refund") await applyRefundWebhook(id, event);
      if (event.kind === "payout") await applyPayoutWebhook(id, event);
    } catch (e) {
      await endWebhook(seen.id, false);
      throw e;
    }
    await endWebhook(seen.id, true);
    return Response.json({ received: true });
  } catch (e) {
    if (e instanceof BadSignature) return new Response(null, { status: 400 });
    log.error("webhook.failed", e, { provider: id });
    return new Response(null, { status: 500 }); // the company will try again
  }
}
