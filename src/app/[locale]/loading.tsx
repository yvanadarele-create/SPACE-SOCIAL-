import { useTranslations } from "next-intl";
export default function Loading() {
  const t = useTranslations("common");
  return <p role="status" className="wrap py-24 text-muted">{t("loading")}…</p>;
}
