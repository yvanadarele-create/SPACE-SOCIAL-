"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/** Reloads the page's data for a short while, for example until a payment company has answered. */
export function RefreshFor({ seconds = 60, every = 4 }: { seconds?: number; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    let left = Math.ceil(seconds / every);
    const id = setInterval(() => { if (left-- <= 0) clearInterval(id); else router.refresh(); }, every * 1000);
    return () => clearInterval(id);
  }, [router, seconds, every]);
  return null;
}
