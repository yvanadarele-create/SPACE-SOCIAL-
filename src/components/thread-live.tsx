"use client";

import { useEffect, useRef } from "react";

/** Keeps the newest message in view. */
export function ThreadEnd({ count }: { count: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);
  return <div ref={end} className="scroll-mb-72" />;
}
