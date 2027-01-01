import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES } from "./messages";

export const routing = defineRouting({ locales: LOCALES, defaultLocale: DEFAULT_LOCALE, localePrefix: "as-needed", localeCookie: { name: "space_locale", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } });
