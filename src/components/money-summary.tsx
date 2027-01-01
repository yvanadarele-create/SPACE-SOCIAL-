import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatMoney } from "@/lib/money";
import { HOLD_DAYS, type Balance } from "@/server/services/earnings";

const NONE = { gross: 0, fees: 0, net: 0, pending: 0, onHold: 0, disputed: 0, available: 0, inPayout: 0, paidOut: 0 };
/** The same figures everywhere a mentor sees money. Each one is a sum of payment records: first how net is made, then where it is. */
export function MoneySummary({ balances, currency, counts, action, detail = false }: { balances: Balance[]; currency: string; counts: { completed: number; upcoming: number }; action?: (b: Balance) => ReactNode; detail?: boolean }) {
  const t = useTranslations("money"), locale = useLocale();
  const rows = balances.length ? balances : [{ currency, ...NONE }];
  return (
    <div className="space-y-4">
      {rows.map((b) => {
        const m = (v: number) => formatMoney(v, b.currency, locale);
        const pending = b.pending + b.onHold + b.disputed;
        return (
          <div key={b.currency} className="sheet p-5 sm:p-7" role="group" aria-label={t("in", { currency: b.currency })}>
            <dl>
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div><dt className="text-muted">{t("available")}</dt><dd className="wide text-4xl font-semibold tracking-tight sm:text-5xl">{m(b.available)}</dd></div>
                {action?.(b)}
              </div>
              <div className="mt-7 grid gap-x-8 gap-y-5 border-t border-line pt-5 sm:grid-cols-4">
                {([["gross", b.gross], ["fees", b.fees], ["net", b.net], ["pending", pending]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted">{t(k)}</dt><dd className="mt-0.5 text-lg font-semibold">{m(v)}</dd></div>)}
              </div>
              {detail && <div className="mt-5 grid gap-x-8 gap-y-3 border-t border-line pt-5 text-sm sm:grid-cols-2">{([["booked", b.pending], ["hold", b.onHold], ["disputed", b.disputed], ["inPayout", b.inPayout], ["paidOut", b.paidOut]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{t(k, { days: HOLD_DAYS })}</dt><dd className="font-medium">{m(v)}</dd></div>)}</div>}
            </dl>
          </div>
        );
      })}
      <dl className="sheet grid grid-cols-2 divide-x divide-line">{([["completed", counts.completed], ["upcoming", counts.upcoming]] as const).map(([k, n]) => <div key={k} className="px-5 py-4 sm:px-7"><dt className="text-sm text-muted">{t(k)}</dt><dd className="wide text-2xl font-semibold">{n.toLocaleString(locale)}</dd></div>)}</dl>
    </div>
  );
}
