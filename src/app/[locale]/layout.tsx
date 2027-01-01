import "./globals.css";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { after } from "next/server";
import type { ReactNode } from "react";
import { Cosmos } from "@/components/cosmos";
import { Toaster } from "@/components/form";
import { isLocale, loadMessages } from "@/i18n/messages";
import { env } from "@/lib/env";
import { runJobsIfDue } from "@/server/jobs";

export const viewport: Viewport = { themeColor: "#000000", colorScheme: "dark" };
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return {
    metadataBase: new URL(env().APP_URL),
    title: { default: t("title"), template: "%s | Space Social" },
    description: t("description"),
    openGraph: { siteName: "Space Social", type: "website", images: ["/brand/icon-512.png"] },
    robots: env().APP_ENV === "production" ? undefined : { index: false, follow: false },
  };
}

/** Only the texts that interactive components need are sent to the browser. */
const CLIENT = ["common", "auth", "nav", "ai", "booking", "reason", "mentor", "errorPage", "room"] as const;

export default async function RootLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (process.env.VERCEL) after(() => runJobsIfDue());
  const all = loadMessages(locale);
  const t = await getTranslations("common");
  return (
    <html lang={locale}>
      <body>
        <NextIntlClientProvider messages={Object.fromEntries(CLIENT.map((k) => [k, all[k]])) as never}>
          <Cosmos />
          {children}
          <Toaster close={t("close")} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
