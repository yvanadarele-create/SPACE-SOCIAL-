import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { requireAdmin } from "./session";

/** Every admin page starts here. The services check the role again. */
export async function adminPage() {
  const actor = (await requireAdmin()) ?? notFound();
  const [t, all, locale] = await Promise.all([getTranslations("admin"), getTranslations(), getLocale()]);
  return { actor, t, all, locale, tz: actor.timezone };
}
