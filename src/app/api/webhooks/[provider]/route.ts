import { BadSignature, isProviderEnabled, providerById } from "@/server/adapters/payments";
import { log } from "@/server/log";
import { applyRefundWebhook, syncPayment } from "@/server/services/payments";

/** A webhook is only a hint to look. The payment's state is then read from the company's own API. */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider: id } = await params;
  const provider = providerById(id);
  if (!provider || !isProviderEnabled(id)) return new Response(null, { status: 404 });
  const raw = await req.text();
  if (raw.length > 500_000) return new Response(null, { status: 413 });
  try {
    const event = provider.parseWebhook(raw, req.headers);
    if (event.kind === "payment") await syncPayment(id, event.providerRef);
    if (event.kind === "refund") await applyRefundWebhook(id, event);
    return Response.json({ received: true });
  } catch (e) {
    if (e instanceof BadSignature) return new Response(null, { status: 400 });
    log.error("webhook.failed", e, { provider: id });
    return new Response(null, { status: 500 }); // the company will try again
  }
}
