import type en from "../../messages/en.json";
import type { LOCALES } from "./messages";

/** Makes the compiler refuse a text key that does not exist. */
declare module "next-intl" {
  interface AppConfig { Locale: (typeof LOCALES)[number]; Messages: typeof en }
}
