import { useTranslations } from "next-intl";
import { withQuery } from "@/lib/query";
import { Pagination } from "./ui";

export function Pager({ path, query = {}, page, pages }: { path: string; query?: Record<string, string | number | undefined>; page: number; pages: number }) {
  const t = useTranslations("common");
  return <Pagination page={page} pages={pages} href={(p) => withQuery(path, { ...query, page: p })} labels={{ nav: t("pages"), previous: t("previous"), next: t("next"), page: t("page", { page, pages }) }} />;
}
