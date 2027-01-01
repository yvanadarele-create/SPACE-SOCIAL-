import { BadgeCheck, Star } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";

type Tone = "neutral" | "purple" | "sky" | "mint" | "rose";
const TONES: Record<Tone, string> = {
  neutral: "bg-white/10 text-soft", purple: "bg-purple-soft text-violet", sky: "bg-sky-soft text-sky",
  mint: "bg-mint-soft text-mint", rose: "bg-rose-soft text-rose",
};
export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-medium ${TONES[tone]}`}>{children}</span>;
}
const STATUS: Record<string, Tone> = {
  requested: "sky", accepted: "purple", awaiting_payment: "sky", confirmed: "mint", completed: "mint", disputed: "rose", declined: "neutral", cancelled: "neutral", refunded: "neutral",
  paid: "mint", pending: "sky", failed: "rose", refund_pending: "sky", succeeded: "mint", processing: "purple", active: "mint", restricted: "sky", suspended: "rose", deletion_pending: "rose", approved: "mint", rejected: "rose", open: "sky",
};
export const Status = ({ value, label }: { value: string; label: string }) => <Badge tone={STATUS[value]}>{label}</Badge>;

export function Verified({ label, title }: { label: string; title?: string }) {
  return <span title={title} className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-mint"><BadgeCheck aria-hidden className="size-4.5" />{label}</span>;
}
export function Rating({ value, label, text }: { value: number; label: string; text?: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Star aria-hidden className="size-4 fill-snow text-sky" strokeWidth={1.5} /><span className="sr-only">{label}</span><span aria-hidden className="font-semibold">{value.toFixed(1)}</span>{text && <span className="text-muted">({text})</span>}
    </span>
  );
}
export function Avatar({ name, fileId, size = 48, alt = "" }: { name: string; fileId: string | null; size?: number; alt?: string }) {
  const style = { width: size, height: size, fontSize: size * 0.38 };
  // eslint-disable-next-line @next/next/no-img-element -- private files need the visitor's own session
  if (fileId) return <img src={`/api/files/${fileId}`} alt={alt} width={size} height={size} style={style} className="shrink-0 rounded-full bg-purple-soft object-cover" />;
  const initials = (name.match(/\p{L}[\p{L}\p{M}'’-]*/gu) ?? ["?"]).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return <span aria-hidden style={style} className="wide inline-flex shrink-0 items-center justify-center rounded-full bg-purple-soft font-semibold text-violet">{initials}</span>;
}
export function PageTitle({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-10 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-4xl sm:text-5xl">{title}</h1>{lead && <p className="mt-2 max-w-[65ch] text-muted">{lead}</p>}</div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}
export function Section({ title, aside, children, id, sheet = true }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; id?: string; sheet?: boolean }) {
  return (
    <section id={id} className="mb-12">
      {title && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-xl">{title}</h2>{aside}</div>}
      {sheet ? <div className="sheet p-5 sm:p-6">{children}</div> : children}
    </section>
  );
}
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sheet flex flex-col items-start gap-3 px-6 py-10 sm:px-10">
      <svg aria-hidden viewBox="0 0 64 36" className="h-9 w-16"><g transform="rotate(-18 32 18)" fill="none" stroke="var(--color-violet)" strokeWidth="1.5"><circle cx="32" cy="18" r="10" fill="var(--color-purple-soft)" /><path d="M22 15C8 17 2 20 4 23s16 3 29 0 25-8 23-11-9-2-15-1" strokeLinecap="round" /></g></svg>
      <h2 className="text-xl">{title}</h2>
      {children && <p className="max-w-[60ch] text-muted">{children}</p>}
      {action}
    </div>
  );
}
export const Quiet = ({ children }: { children: ReactNode }) => <p className="text-muted">{children}</p>;
export function Note({ tone = "purple", children }: { tone?: Tone; children: ReactNode }) {
  return <div className={`rounded-2xl px-4 py-3 ${TONES[tone]}`}>{children}</div>;
}
/** Wide tables scroll inside their own box, so the page itself never scrolls sideways. */
export function Table({ head, rows, label }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; label: string }) {
  return (
    <div className="sheet overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full min-w-[42rem] text-left text-[.95rem]">
        <thead><tr className="border-b border-line">{head.map((h, i) => <th key={i} scope="col" className="px-4 py-3 font-semibold text-muted">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-b border-line last:border-0">{r.cells.map((c, i) => <td key={i} className="px-4 py-3 align-top">{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
export function Pagination({ page, pages, href, labels }: { page: number; pages: number; href: (p: number) => string; labels: { nav: string; previous: string; next: string; page: string } }) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={labels.nav} className="mt-6 flex items-center gap-4">
      {page > 1 && <Link className="btn btn-plain btn-small" href={href(page - 1)}>{labels.previous}</Link>}
      <span className="text-muted">{labels.page}</span>
      {page < pages && <Link className="btn btn-plain btn-small" href={href(page + 1)}>{labels.next}</Link>}
    </nav>
  );
}
export function Tabs({ items, label }: { items: { href: string; label: string; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="mb-8 flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-white/5 p-1">
      {items.map((i) => <Link key={i.href} href={i.href} aria-current={i.active ? "page" : undefined} className={`whitespace-nowrap rounded-full px-4 py-2 font-medium transition-colors ${i.active ? "bg-white/14 text-snow" : "text-muted hover:text-ink"}`}>{i.label}</Link>)}
    </nav>
  );
}
