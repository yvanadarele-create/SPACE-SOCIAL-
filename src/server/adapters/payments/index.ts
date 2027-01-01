import { env } from "@/lib/env";
import { isCurrency, type Currency } from "@/lib/money";
import { paystack } from "./paystack";
import { stripe } from "./stripe";
import { testProvider } from "./test";
import type { PaymentProvider } from "./types";

const ALL: Record<string, PaymentProvider> = { paystack, stripe, test: testProvider };

const enabled = () => env().PAYMENT_PROVIDERS.split(",").map((p) => ALL[p.trim()]).filter(Boolean);

/** PAYMENT_PROVIDERS is in order of preference: the first one that handles the currency is used. */
export const providerFor = (currency: string): PaymentProvider | null =>
  isCurrency(currency) ? (enabled().find((p) => p.currencies.includes(currency)) ?? null) : null;

/** Includes disabled providers, so that an old payment can still be refunded. */
export const providerById = (id: string): PaymentProvider | null => ALL[id] ?? null;
export const isProviderEnabled = (id: string) => enabled().some((p) => p.id === id);
export const payableCurrencies = (): Currency[] => [...new Set(enabled().flatMap((p) => [...p.currencies]))];
export * from "./types";
