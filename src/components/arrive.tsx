"use client";
import type { ReactNode } from "react";
import { usePathname } from "@/i18n/navigation";

/** Lets each new page fade in. Forms and filters that stay on the same page are not interrupted. */
export function Arrive({ children }: { children: ReactNode }) {
  return <div key={usePathname()} className="arrive">{children}</div>;
}
