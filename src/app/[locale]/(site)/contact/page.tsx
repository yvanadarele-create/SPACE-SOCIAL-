import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ContactForm } from "@/components/contact-form";
import { PublicPage } from "@/components/site";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("contact");
  return { title: t("title"), description: t("lead") };
}
export default async function Contact() {
  const t = await getTranslations("contact");
  return <PublicPage title={t("title")} lead={t("lead")}><p className="mb-8 max-w-xl border-l-4 border-fuchsia pl-4">{t("urgent")}</p><ContactForm /></PublicPage>;
}
