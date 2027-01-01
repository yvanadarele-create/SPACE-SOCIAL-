import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell";
import { currentView, requireActor } from "@/server/session";

export const metadata: Metadata = { robots: { index: false } };
export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  return <AppShell actor={actor} view={await currentView(actor)}>{children}</AppShell>;
}
