"use client";
import { useTranslations } from "next-intl";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations("errorPage");
  return (
    <main className="wrap py-24">
      <h1 className="text-4xl">{t("broken")}</h1>
      <p role="alert" className="mt-3 max-w-[60ch] text-muted">{t("brokenBody")}</p>
      <button type="button" onClick={reset} className="btn btn-primary mt-6">{t("retry")}</button>
    </main>
  );
}
