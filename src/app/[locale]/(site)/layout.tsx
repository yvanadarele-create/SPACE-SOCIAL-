import type { ReactNode } from "react";
import { Arrive } from "@/components/arrive";
import { DevelopmentNote, SiteFooter, SiteHeader, SkipLink } from "@/components/site";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <><SkipLink /><DevelopmentNote /><SiteHeader /><Arrive>{children}</Arrive><SiteFooter /></>;
}
