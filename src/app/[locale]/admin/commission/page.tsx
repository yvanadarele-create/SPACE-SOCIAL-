import { adminCommission } from "@/app/actions";
import { ActionForm, Input, Password, Submit, Textarea } from "@/components/form";
import { PageTitle, Quiet, Section, Table } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { formatPercent } from "@/lib/money";
import { adminPage } from "@/server/admin-page";
import { commissionHistory, currentCommissionBps, MAX_BPS } from "@/server/services/commission";

export default async function Commission() {
  const { actor, t, all, locale, tz } = await adminPage();
  const [rows, bps] = [await commissionHistory(actor), await currentCommissionBps()];
  return (
    <>
      <PageTitle title={t("commission")} />
      <Section>
        <p className="text-muted">{t("fee.now")}</p><p className="wide text-5xl font-semibold tracking-tight">{formatPercent(bps, locale)}</p><p className="mt-3 max-w-[62ch] text-muted">{t("fee.body")}</p>
        <ActionForm key={bps} action={adminCommission} className="mt-7 max-w-md space-y-5 border-t border-line pt-6"><Input name="percent" type="number" inputMode="decimal" min={0} max={MAX_BPS / 100} step="0.01" label={t("fee.new")} hint={t("fee.hint", { max: MAX_BPS / 100 })} defaultValue={bps / 100} /><Textarea name="reason" label={t("reason")} rows={2} maxLength={1000} /><Password name="password" label={all("mentorApp.passwordCheck")} autoComplete="current-password" /><Submit>{t("fee.save")}</Submit></ActionForm>
      </Section>
      <Section title={t("fee.history")} sheet={false}>{rows.length ? <Table label={t("fee.history")} head={[t("when"), t("commission"), t("who"), t("fee.reason")]} rows={rows.map(({ c, by }) => ({ key: c.id, cells: [formatDateTime(c.createdAt, locale, tz), formatPercent(c.bps, locale), by ?? t("system"), c.reason] }))} /> : <Quiet>{t("fee.noHistory")}</Quiet>}</Section>
    </>
  );
}
