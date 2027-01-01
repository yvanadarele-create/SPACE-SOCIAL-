import { env } from "@/lib/env";
import { hmacHex, safeEqual } from "@/server/crypto";
import { BadSignature, parseSignatureHeader, type PaymentProvider, type RefundState } from "./types";

// Stripe uses the currency's smallest real unit, the same as our own amounts (XOF has none).
async function call(path: string, form?: Record<string, string>, idempotencyKey?: string) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${env().STRIPE_SECRET_KEY}`,
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    body: form ? new URLSearchParams(form) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Stripe ${path.split("/")[1]}: ${res.status} ${json?.error?.code ?? ""}`);
  return json;
}
const refundStatus = (s: string): RefundState["status"] => (s === "succeeded" ? "succeeded" : s === "failed" || s === "canceled" ? "failed" : "pending");

export const stripe: PaymentProvider = {
  id: "stripe",
  isTest: false,
  currencies: ["USD", "EUR", "XOF"],
  async createCheckout({ reference, amountMinor, currency, email, description, returnUrl }) {
    const s = await call("/checkout/sessions", {
      mode: "payment", client_reference_id: reference, customer_email: email, success_url: returnUrl, cancel_url: returnUrl,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": currency.toLowerCase(),
      "line_items[0][price_data][unit_amount]": String(amountMinor),
      "line_items[0][price_data][product_data][name]": description,
      "payment_intent_data[metadata][reference]": reference,
    }, reference);
    return { providerRef: s.id, url: s.url };
  },
  async getPayment(ref) {
    const s = await call(`/checkout/sessions/${encodeURIComponent(ref)}`);
    return {
      status: s.payment_status === "paid" ? "succeeded" : s.status === "expired" ? "failed" : "pending",
      amountMinor: s.amount_total, currency: String(s.currency).toUpperCase(),
    };
  },
  async refund({ providerRef, refundId, amountMinor }) {
    const s = await call(`/checkout/sessions/${encodeURIComponent(providerRef)}`);
    const r = await call("/refunds", {
      payment_intent: s.payment_intent, amount: String(amountMinor), "metadata[payment_ref]": providerRef,
    }, refundId);
    return { status: refundStatus(r.status), providerRef: r.id, failure: r.failure_reason };
  },
  parseWebhook(raw, headers) {
    const { timestamp, signatures } = parseSignatureHeader(headers.get("stripe-signature"));
    const expected = hmacHex("sha256", env().STRIPE_WEBHOOK_SECRET!, `${timestamp}.${raw}`);
    if (!signatures.some((s) => safeEqual(s, expected))) throw new BadSignature("wrong signature");
    const e = JSON.parse(raw);
    const o = e.data?.object;
    if (/^checkout\.session\.(completed|async_payment_succeeded|async_payment_failed|expired)$/.test(e.type)) {
      return { kind: "payment", providerRef: o.id };
    }
    if (/^refund\.(created|updated|failed)$/.test(e.type) && o.metadata?.payment_ref) {
      return { kind: "refund", paymentRef: o.metadata.payment_ref, refundRef: o.id, status: refundStatus(o.status), failure: o.failure_reason };
    }
    return { kind: "ignored" };
  },
};
