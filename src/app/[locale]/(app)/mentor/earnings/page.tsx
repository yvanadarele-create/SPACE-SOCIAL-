import { getLocale, getTranslations } from "next-intl/server";
import { requestPayout, savePayoutDetails } from "@/app/actions";
import { Confirm } from "@/components/confirm";
import { ActionForm, Choices, Password, Submit, Textarea } from "@/components/form";
import { MoneySummary } from "@/components/money-summary";
import { Badge, PageTitle, Quiet, Section, Status, Table } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { formatMoney, formatPercent } from "@/lib/money";
import { mentorBalances, mentorSessionCounts, type EarningStatus } from "@/server/services/earnings";
import { getMentorWorkspace } from "@/server/services/mentors";
import { mentorEarnings, mentorPayouts } from "@/server/services/payments";
import { requireMentor } from "@/server/session";

const STATE: Record<EarningStatus, string> = { pending: "pending", eligible: "pending", available: "succeeded", in_payout: "processing", paid: "paid", disputed: "disputed", refunding: "refund_pending", refunded: "refunded" };
export default async function Earnings() {
  const actor = await requireMentor();
  const [t, locale, w, balances, counts, sessions, payouts] = await Promise.all([getTranslations(), getLocale(), getMentorWorkspace(actor.id), mentorBalances(actor.id), mentorSessionCounts(actor.id), mentorEarnings(actor.id), mentorPayouts(actor.id)]);
  const method = w?.profile.payoutDetailsEnc ? (w.profile.payoutMethod as "bank") : null;
  return (
    <>
      <PageTitle title={t("dash.earnings")} />
      <Section sheet={false}><MoneySummary detail balances={balances} currency={w?.profile.currency ?? "XOF"} counts={counts} action={(b) => b.available > 0 && (method ? <Confirm action={requestPayout} hidden={{ currency: b.currency }} trigger={t("mentorApp.requestPayout", { amount: formatMoney(b.available, b.currency, locale) })} title={t("mentorApp.payoutConfirm")} body={t("mentorApp.payoutBody")} confirm={t("mentorApp.requestPayout", { amount: formatMoney(b.available, b.currency, locale) })} className="btn btn-primary" /> : <a href="#details" className="btn btn-plain">{t("money.addDetails")}</a>)} /></Section>
      {sessions.length > 0 && <Section title={t("mentorApp.transactions")} sheet={false}><Table label={t("mentorApp.transactions")} head={[t("seeker.date"), t("mentorApp.seeker"), t("mentorApp.price2"), t("mentorApp.fee"), t("mentorApp.net"), t("seeker.status")]} rows={sessions.map(({ e, startsAt, feeBps, other }) => ({ key: e.bookingId, cells: [formatDate(startsAt, locale, actor.timezone), <Link key="l" href={`/bookings/${e.bookingId}`} className="link">{other}</Link>, <span key="p">{formatMoney(e.grossMinor, e.currency, locale)} {e.isTest && <Badge>{t("seeker.testMark")}</Badge>}</span>, <span key="f">{formatMoney(e.commissionMinor, e.currency, locale)} <span className="text-muted">({formatPercent(feeBps, locale)})</span></span>, formatMoney(e.netMinor, e.currency, locale), <div key="s"><Status value={STATE[e.status]} label={t(`money.state.${e.status}`)} />{e.status === "eligible" && e.releaseAt && <p className="mt-1 text-sm text-muted">{t("money.from", { date: formatDate(e.releaseAt, locale, actor.timezone) })}</p>}</div>] }))} /></Section>}
      <Section id="details" title={t("mentorApp.details")}>
        {method && <p className="mb-5">{t("mentorApp.detailsSaved", { method: t(`mentorApp.methods.${method}`) })}</p>}
        <ActionForm action={savePayoutDetails} resetOnSuccess className="max-w-xl space-y-5">
          <Choices type="radio" name="method" legend={t("mentorApp.method")} options={(["mobile_money", "bank"] as const).map((v) => ({ value: v, label: t(`mentorApp.methods.${v}`) }))} defaultValue={method ? [method] : []} />
          <Textarea name="details" label={t("mentorApp.detailsLabel")} hint={t("mentorApp.detailsHint")} rows={2} maxLength={300} />
          <Password name="password" label={t("mentorApp.passwordCheck")} autoComplete="current-password" /><Submit className="btn btn-plain">{t("mentorApp.saveDetails")}</Submit>
        </ActionForm>
      </Section>
      <Section title={t("mentorApp.payouts")} sheet={false}>{payouts.length ? <Table label={t("mentorApp.payouts")} head={[t("seeker.date"), t("seeker.amount"), t("seeker.status"), t("mentorApp.reference")]} rows={payouts.map((p) => ({ key: p.id, cells: [formatDate(p.createdAt, locale, actor.timezone), formatMoney(p.amountMinor, p.currency, locale), <Status key="s" value={p.status} label={t(`payout.${p.status}`)} />, p.reference ?? p.note ?? ""] }))} /> : <Quiet>{t("mentorApp.noPayouts")}</Quiet>}</Section>
    </>
  );
}
