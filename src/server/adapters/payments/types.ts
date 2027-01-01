import type { Currency } from "@/lib/money";

export type PaymentState = { status: "pending" | "succeeded" | "failed"; amountMinor: number; currency: string };
export type RefundState = { status: "pending" | "succeeded" | "failed"; providerRef: string | null; failure?: string };
export type WebhookEvent =
  | { kind: "payment"; providerRef: string }
  | { kind: "refund"; paymentRef: string; refundRef: string | null; status: RefundState["status"]; failure?: string }
  | { kind: "payout"; reference: string; status: "paid" | "failed" }
  | { kind: "ignored" };

/**
 * The only thing the booking system knows about a payment company.
 * Adding one means writing this interface and listing it in ./index.ts.
 */
export interface PaymentProvider {
  id: string;
  isTest: boolean;
  currencies: readonly Currency[];
  createCheckout(input: {
    reference: string; amountMinor: number; currency: Currency; email: string; description: string; returnUrl: string;
  }): Promise<{ providerRef: string; url: string }>;
  /** Asks the company itself. This answer, never the browser's, decides whether a booking is paid. */
  getPayment(providerRef: string): Promise<PaymentState>;
  refund(input: { providerRef: string; refundId: string; amountMinor: number; currency: string }): Promise<RefundState>;
  /** Throws when the signature is wrong. */
  parseWebhook(rawBody: string, headers: Headers): WebhookEvent;
}

export class BadSignature extends Error {}

/** "t=…,v1=…" headers, as both Stripe and Paystack send them. */
export function parseSignatureHeader(header: string | null): { timestamp: string; signatures: string[] } {
  const parts = (header ?? "").split(",").map((p) => p.trim().split(/=([\s\S]*)/));
  const timestamp = parts.find(([k]) => k === "t")?.[1] ?? "";
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!/^\d+$/.test(timestamp) || !signatures.length) throw new BadSignature("missing signature");
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) throw new BadSignature("expired signature");
  return { timestamp, signatures };
}
