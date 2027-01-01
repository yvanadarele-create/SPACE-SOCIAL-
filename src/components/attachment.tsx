"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Chooses one file for a message. The chosen name is shown, because the browser's own field is hidden. */
export function AttachFile({ label, remove, hint }: { label: string; remove: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  useEffect(() => {
    const form = input.current?.form, clear = () => setName("");
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <label className="btn btn-plain btn-small has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-violet"><Paperclip aria-hidden className="size-4" />{label}<input ref={input} type="file" name="file" title={hint} accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setName(e.target.files?.[0]?.name ?? "")} className="sr-only" /></label>
      {name ? <><span className="min-w-0 truncate text-sm">{name}</span><button type="button" aria-label={remove} onClick={() => { if (input.current) input.current.value = ""; setName(""); }} className="rounded-full p-1.5 hover:bg-white/10"><X aria-hidden className="size-4" /></button></> : <span className="hidden text-sm text-muted sm:inline">{hint}</span>}
    </div>
  );
}
export function Attachment({ id, name, image, spaced, openLabel }: { id: string; name: string; image: boolean; spaced: boolean; openLabel: string }) {
  return (
    <a href={`/api/files/${id}`} target="_blank" rel="noopener noreferrer" aria-label={`${name}, ${openLabel}`} className={`${spaced ? "mt-2" : ""} ${image ? "block" : "flex items-center gap-2 underline underline-offset-4"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private files need the visitor's own session */}
      {image ? <img src={`/api/files/${id}`} alt={name} loading="lazy" className="max-h-72 max-w-full rounded-xl" /> : <><FileText aria-hidden className="size-5 shrink-0" />{name}</>}
    </a>
  );
}
