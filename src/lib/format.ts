type D = Date | string;
const f = (locale: string, tz: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { timeZone: tz, ...o });

export const formatDateTime = (d: D, locale: string, tz: string) => f(locale, tz, { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const formatDate = (d: D, locale: string, tz = "UTC") => f(locale, tz, { day: "numeric", month: "long", year: "numeric" }).format(new Date(d));
export const formatTime = (d: D, locale: string, tz: string) => f(locale, tz, { hour: "2-digit", minute: "2-digit" }).format(new Date(d));
export const formatDay = (d: D, locale: string, tz: string) => f(locale, tz, { weekday: "short", day: "numeric", month: "short" }).format(new Date(d));
export const formatShort = (d: D, locale: string, tz: string) => f(locale, tz, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(d));
/** 1 is Monday. 1 January 2024 was a Monday. */
export const weekdayName = (n: number, locale: string) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, n)));

export const LANGUAGES = ["fr", "en", "dyu", "bci", "wo", "bm", "ee", "ff", "ha", "yo", "ig", "ln", "sw", "ar", "pt", "es", "de", "it", "zh"];
const EXTRA: Record<string, string> = { dyu: "Dioula", bci: "Baoulé" };
export function languageName(code: string, locale: string): string {
  if (EXTRA[code]) return EXTRA[code];
  const n = new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;
  return n.charAt(0).toLocaleUpperCase(locale) + n.slice(1);
}
