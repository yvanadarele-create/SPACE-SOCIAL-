import en from "../../messages/en.json";
import fr from "../../messages/fr.json";

/** To add a language: copy messages/en.json, translate it, add the legal pages, and list it here. */
export const LOCALES = ["en", "fr"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", fr: "Français" };

const all: Record<Locale, unknown> = { en, fr };
export const isLocale = (l: unknown): l is Locale => (LOCALES as readonly unknown[]).includes(l);
export const normalizeLocale = (l: unknown): Locale => (isLocale(l) ? l : DEFAULT_LOCALE);
export const loadMessages = (l: Locale) => all[l] as typeof en;
/** Names stored in the database carry one entry per language. */
export const localized = (v: Record<string, string>, l: string) => v[l] ?? v.en ?? Object.values(v)[0] ?? "";
