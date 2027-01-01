import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { env } from "@/lib/env";
import { BadSignature, type PaymentProvider } from "./types";

/**
 * Development and staging only: no money exists here. The checkout page says so,
 * payments are stored with is_test, and env() refuses to start in production with it.
 */
export const testProvider: PaymentProvider = {
  id: "test",
  isTest: true,
  currencies: ["XOF", "USD", "EUR"],
  async createCheckout({ reference }) {
    return { providerRef: reference, url: `${env().APP_URL}/checkout/test/${reference}` };
  },
  async getPayment(ref) {
    const [p] = await db.select().from(schema.payments).where(and(eq(schema.payments.provider, "test"), eq(schema.payments.providerRef, ref)));
    return { status: p?.status ?? "failed", amountMinor: p?.amountMinor ?? 0, currency: p?.currency ?? "" };
  },
  async refund({ refundId }) {
    return { status: "succeeded", providerRef: `test_${refundId}` };
  },
  parseWebhook() {
    throw new BadSignature("the test provider has no webhooks");
  },
};
