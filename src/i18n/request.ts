import { getRequestConfig } from "next-intl/server";
import { loadMessages, normalizeLocale } from "./messages";

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = normalizeLocale(await requestLocale);
  return { locale, messages: loadMessages(locale), timeZone: "UTC" };
});
