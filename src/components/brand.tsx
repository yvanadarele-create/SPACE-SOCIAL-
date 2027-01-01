import { Link } from "@/i18n/navigation";

export function Brand({ label, href = "/" }: { label: string; href?: string }) {
  return (
    <Link href={href} aria-label={label} className="group/brand flex items-center gap-2.5 text-white">
      {/* eslint-disable-next-line @next/next/no-img-element -- a 3 KB icon that is already the right size */}
      <img src="/brand/icon-96.webp" alt="" width={40} height={40} className="size-10 transition-transform duration-500 group-hover/brand:scale-105" />
      <span className="wide whitespace-nowrap text-lg font-bold">Space Social</span>
    </Link>
  );
}
