import type { ReactNode } from "react";
import { DevelopmentNote, SiteFooter, SiteHeader, SkipLink } from "@/components/site";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <><SkipLink /><DevelopmentNote /><SiteHeader />{children}<SiteFooter /></>;
}
