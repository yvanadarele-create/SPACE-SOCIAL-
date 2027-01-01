import { env } from "@/lib/env";
import { hmacHex, safeEqual } from "@/server/crypto";
import { BadSignature, parseSignatureHeader, type PaymentProvider, type RefundState } from "./types";

// https://paystack.com/docs/api : XOF has no subunit, but Paystack still expects the amount multiplied by 100.
const SCALE = 100;

async function call(path: string, body?: unknown) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${env().PAYSTACK_SECRET_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.status) throw new Error(`Paystack ${path.split("/")[1]}: ${res.status} ${json?.message ?? ""}`);
  return json.data;
}

const refundStatus = (s: string): RefundState["status"] => (s === "processed" ? "succeeded" : s === "failed" ? "failed" : "pending");

export const paystack: PaymentProvider = {
  id: "paystack",
  isTest: false,
  currencies: ["XOF"],
  async createCheckout({ reference, amountMinor, currency, email, returnUrl }) {
    const d = await call("/transaction/initialize", {
      reference, email, currency, amount: String(amountMinor * SCALE), callback_url: returnUrl,
    });
    return { providerRef: d.reference, url: d.authorization_url };
  },
  async getPayment(ref) {
    const d = await call(`/transaction/verify/${encodeURIComponent(ref)}`);
    return {
      status: d.status === "success" ? "succeeded" : d.status === "failed" || d.status === "reversed" ? "failed" : "pending",
      amountMinor: Number(d.amount) / SCALE, currency: d.currency,
    };
  },
  async refund({ providerRef, refundId, amountMinor }) {
    const d = await call("/refund", { transaction: providerRef, amount: amountMinor * SCALE, reference: refundId });
    return { status: refundStatus(d.status), providerRef: d.reference ?? refundId };
  },
  parseWebhook(raw, headers) {
    const { timestamp, signatures } = parseSignatureHeader(headers.get("paystack-signature"));
    const expected = hmacHex("sha512", env().PAYSTACK_WEBHOOK_SECRET!, `${timestamp}.${raw}`);
    // Each value is "<key id>:<signature>".
    if (!signatures.some((s) => safeEqual(s.slice(s.lastIndexOf(":") + 1), expected))) throw new BadSignature("wrong signature");
    const e = JSON.parse(raw);
    if (e.event === "charge.success") return { kind: "payment", providerRef: e.data.reference };
    if (/^refund\./.test(e.event)) {
      return { kind: "refund", paymentRef: e.data.transaction_reference, refundRef: e.data.refund_reference, status: refundStatus(e.event.slice(7)) };
    }
    if (/^transfer\.(success|failed|reversed)$/.test(e.event)) return { kind: "payout", reference: e.data.reference, status: e.event === "transfer.success" ? "paid" : "failed" };
    return { kind: "ignored" };
  },
};
