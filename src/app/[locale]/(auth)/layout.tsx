import type { ReactNode } from "react";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <><SkipLink /><SiteHeader /><main id="content" className="wrap flex justify-center py-12 sm:py-16"><div className="w-full max-w-lg">{children}</div></main><SiteFooter /></>;
}
