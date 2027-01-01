export const CURRENCIES = ["XOF", "USD", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** XOF has no subunit: 5000 XOF is stored as 5000. 50 USD is stored as 5000 cents. */
const DECIMALS: Record<Currency, number> = { XOF: 0, USD: 2, EUR: 2 };
export const decimals = (c: string) => DECIMALS[c as Currency] ?? 2;
export const isCurrency = (c: string): c is Currency => (CURRENCIES as readonly string[]).includes(c);

export function toMinor(amount: number, currency: string): number {
  return Math.round(amount * 10 ** decimals(currency));
}
export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** decimals(currency);
}
export function formatMoney(minor: number, currency: string, locale: string): string {
  const digits = decimals(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency", currency, minimumFractionDigits: minor % 10 ** digits ? digits : 0, maximumFractionDigits: digits,
  }).format(toMajor(minor, currency));
}
export const platformFee = (priceMinor: number, bps: number) => Math.round((priceMinor * bps) / 10_000);
export const formatPercent = (bps: number, locale: string) => new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(bps / 10_000);
