import { getLocale, getTranslations } from "next-intl/server";
import { requestPayout, savePayoutDetails } from "@/app/actions";
import { Confirm } from "@/components/confirm";
import { ActionForm, Choices, Password, Submit, Textarea } from "@/components/form";
import { Badge, Empty, PageTitle, Quiet, Section, Status, Table } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { getMentorWorkspace } from "@/server/services/mentors";
import { HOLD_DAYS, mentorBalances, mentorPayouts, mentorTransactions } from "@/server/services/payments";
import { requireMentor } from "@/server/session";

export default async function Earnings() {
  const actor = await requireMentor();
  const [t, locale, w, balances, sessions, payouts] = await Promise.all([getTranslations(), getLocale(), getMentorWorkspace(actor.id), mentorBalances(actor.id), mentorTransactions(actor.id), mentorPayouts(actor.id)]);
  const method = w?.profile.payoutDetailsEnc ? (w.profile.payoutMethod as "bank") : null;
  return (
    <>
      <PageTitle title={t("dash.earnings")} />
      {balances.map((b) => {
        const m = (v: number) => formatMoney(v, b.currency, locale);
        return (
          <Section key={b.currency} title={balances.length > 1 ? b.currency : undefined}>
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div><p className="text-muted">{t("mentorApp.available")}</p><p className="wide text-4xl font-bold">{m(b.available)}</p></div>
              {b.available > 0 && method && <Confirm action={requestPayout} hidden={{ currency: b.currency }} trigger={t("mentorApp.requestPayout", { amount: m(b.available) })} title={t("mentorApp.payoutConfirm")} body={t("mentorApp.payoutBody")} confirm={t("mentorApp.requestPayout", { amount: m(b.available) })} className="btn btn-primary" />}
            </div>
            <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-4">{([["onHold", b.onHold], ["inPayout", b.inPayout], ["paidOut", b.paidOut], ["feesPaid", b.fees]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{k === "onHold" ? t("mentorApp.onHold", { days: HOLD_DAYS }) : t(`mentorApp.${k}`)}</dt><dd className="font-semibold">{m(v)}</dd></div>)}</dl>
          </Section>
        );
      })}
      {!balances.length && <div className="mb-10"><Empty title={t("mentorApp.noEarnings")} /></div>}
      <Section title={t("mentorApp.details")}>
        {method && <p className="mb-5">{t("mentorApp.detailsSaved", { method: t(`mentorApp.methods.${method}`) })}</p>}
        <ActionForm action={savePayoutDetails} resetOnSuccess className="max-w-xl space-y-5">
          <Choices type="radio" name="method" legend={t("mentorApp.method")} options={(["mobile_money", "bank"] as const).map((v) => ({ value: v, label: t(`mentorApp.methods.${v}`) }))} defaultValue={method ? [method] : []} />
          <Textarea name="details" label={t("mentorApp.detailsLabel")} hint={t("mentorApp.detailsHint")} rows={2} maxLength={300} />
          <Password name="password" label={t("mentorApp.passwordCheck")} autoComplete="current-password" /><Submit className="btn btn-plain">{t("mentorApp.saveDetails")}</Submit>
        </ActionForm>
      </Section>
      <Section title={t("mentorApp.payouts")} sheet={false}>{payouts.length ? <Table label={t("mentorApp.payouts")} head={[t("seeker.date"), t("seeker.amount"), t("seeker.status"), t("mentorApp.reference")]} rows={payouts.map((p) => ({ key: p.id, cells: [formatDate(p.createdAt, locale, actor.timezone), formatMoney(p.amountMinor, p.currency, locale), <Status key="s" value={p.status} label={t(`payout.${p.status}`)} />, p.reference ?? p.note ?? ""] }))} /> : <Quiet>{t("mentorApp.noPayouts")}</Quiet>}</Section>
      {sessions.length > 0 && <Section title={t("mentorApp.transactions")} sheet={false}><Table label={t("mentorApp.transactions")} head={[t("seeker.date"), t("mentorApp.seeker"), t("mentorApp.price2"), t("mentorApp.fee"), t("mentorApp.net"), t("seeker.status")]} rows={sessions.map((r) => ({ key: r.b.id, cells: [formatDate(r.b.startsAt, locale, actor.timezone), <Link key="l" href={`/bookings/${r.b.id}`} className="link">{r.other}</Link>, <span key="p">{formatMoney(r.b.priceMinor, r.b.currency, locale)} {r.isTest && <Badge>{t("seeker.testMark")}</Badge>}</span>, formatMoney(r.b.feeMinor, r.b.currency, locale), formatMoney(r.b.priceMinor - r.b.feeMinor, r.b.currency, locale), <Status key="s" value={r.b.status} label={t(`booking.status.${r.b.status}`)} />] }))} /></Section>}
    </>
  );
}
