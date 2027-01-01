"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "@/i18n/navigation";

/** Keeps the newest message in view, and looks for new ones while the page is visible. */
export function ThreadLive({ id, last, count, incoming }: { id: string; last: string; count: number; incoming: boolean }) {
  const router = useRouter(), end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);
  // Opening a message marks it as read. The menu was drawn before that, so its counters are fetched again.
  useEffect(() => { if (incoming) router.refresh(); }, [last, incoming, router]);
  useEffect(() => {
    const timer = setInterval(async () => {
      if (document.hidden) return;
      const r = await fetch(`/api/messages/${id}?since=${encodeURIComponent(last)}`).catch(() => null);
      if (r?.ok && (await r.json()).fresh) router.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [id, last, router]);
  return <div ref={end} className="scroll-mb-64" />;
}
