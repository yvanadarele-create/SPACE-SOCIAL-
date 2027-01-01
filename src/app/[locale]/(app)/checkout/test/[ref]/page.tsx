import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { simulatePayment } from "@/app/actions";
import { ActionForm, Submit } from "@/components/form";
import { Note, PageTitle } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { isProviderEnabled } from "@/server/adapters/payments";
import { orNotFound, uuidOr404 } from "@/server/page";
import { getTestPayment } from "@/server/services/payments";
import { requireActor } from "@/server/session";

export default async function TestCheckout({ params }: { params: Promise<{ ref: string }> }) {
  if (!isProviderEnabled("test")) notFound();
  const ref = uuidOr404((await params).ref);
  const [t, locale, actor] = [await getTranslations("booking"), await getLocale(), await requireActor()];
  const p = await orNotFound(getTestPayment(actor, ref));
  return (
    <>
      <PageTitle title={t("testTitle")} /><Note tone="gold">{t("testBody")}</Note>
      <p className="wide my-8 text-4xl font-bold">{formatMoney(p.amountMinor, p.currency, locale)}</p>
      <ActionForm action={simulatePayment} hidden={{ reference: ref }} className="flex flex-wrap gap-2"><Submit name="outcome" value="succeeded">{t("testOk")}</Submit><Submit name="outcome" value="failed" className="btn btn-plain">{t("testFail")}</Submit></ActionForm>
    </>
  );
}
