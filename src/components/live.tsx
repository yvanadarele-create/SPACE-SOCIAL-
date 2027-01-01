"use client";

import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";

/**
 * Shows new messages, read marks and notifications as they happen. The connection only says "something changed" and the
 * page is then read again. It closes while the page is hidden, and if it cannot be opened the page looks every 20 seconds.
 */
export function Live() {
  const router = useRouter();
  useEffect(() => {
    let source: EventSource | null = null, soon: ReturnType<typeof setTimeout> | undefined, ready = false, missed = false;
    const look = () => { clearTimeout(soon); soon = setTimeout(() => router.refresh(), 120); };
    const open = () => {
      if (source || document.hidden) return;
      source = new EventSource("/api/live");
      // Anything that happened while there was no connection is caught up once.
      source.addEventListener("ready", () => { ready = true; if (missed) look(); missed = false; });
      source.onmessage = look;
      source.onerror = () => { ready = false; missed = true; if (source?.readyState === EventSource.CLOSED) source = null; };
    };
    const close = () => { source?.close(); source = null; ready = false; missed = true; };
    const seen = () => (document.hidden ? close() : open());
    const slow = setInterval(() => { if (!document.hidden && !ready) { look(); open(); } }, 20_000);
    open();
    document.addEventListener("visibilitychange", seen);
    return () => { close(); clearInterval(slow); clearTimeout(soon); document.removeEventListener("visibilitychange", seen); };
  }, [router]);
  return null;
}
