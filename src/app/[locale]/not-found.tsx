import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("errorPage");
  return (
    <main className="wrap py-24">
      <h1 className="text-4xl">{t("notFound")}</h1>
      <p className="mt-3 max-w-[60ch] text-muted">{t("notFoundBody")}</p>
      <Link href="/" className="btn btn-primary mt-6">{t("home")}</Link>
    </main>
  );
}
