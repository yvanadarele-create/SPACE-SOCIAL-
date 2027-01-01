import type { ReactNode } from "react";
import { Arrive } from "@/components/arrive";
import { SiteFooter, SiteHeader, SkipLink } from "@/components/site";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <><SkipLink /><SiteHeader /><main id="content" className="wrap max-w-xl py-12 sm:py-16"><Arrive>{children}</Arrive></main><SiteFooter /></>;
}
