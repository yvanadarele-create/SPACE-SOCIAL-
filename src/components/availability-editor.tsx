"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { saveAvailability } from "@/app/actions";
import { ActionForm, Submit } from "./form";

type W = { key: number; weekday: number; start: string; end: string };
type Labels = { days: string[]; add: string; closed: string; start: string; end: string; remove: string; save: string };

export function AvailabilityEditor({ initial, labels }: { initial: Omit<W, "key">[]; labels: Labels }) {
  const [rows, setRows] = useState<W[]>(() => initial.map((w, key) => ({ ...w, key })));
  const [next, setNext] = useState(initial.length);
  const change = (key: number, part: Partial<W>) => setRows((r) => r.map((w) => (w.key === key ? { ...w, ...part } : w)));
  const add = (weekday: number) => {
    const last = rows.filter((w) => w.weekday === weekday).at(-1);
    setRows([...rows, { key: next, weekday, start: last && last.end < "20:00" && last.end !== "00:00" ? last.end : "09:00", end: last && last.end < "20:00" && last.end !== "00:00" ? "20:00" : "12:00" }]);
    setNext(next + 1);
  };
  return (
    <ActionForm action={saveAvailability} hidden={{ windows: JSON.stringify(rows.map(({ weekday, start, end }) => ({ weekday, start, end }))) }} className="">
      <ul>
        {labels.days.map((day, i) => {
          const mine = rows.filter((w) => w.weekday === i + 1);
          return (
            <li key={day} className="grid gap-x-6 gap-y-3 border-b border-line py-4 first:pt-0 sm:grid-cols-[8rem_1fr_auto] sm:items-start">
              <h3 className="text-base first-letter:uppercase sm:pt-2">{day}</h3>
              <div className="space-y-2">
                {mine.map((w) => (
                  <div key={w.key} className="flex items-center gap-2">
                    <input type="time" aria-label={`${day}, ${labels.start}`} value={w.start} onChange={(e) => change(w.key, { start: e.target.value })} className="input !w-36 !px-2.5" />
                    <span aria-hidden>–</span>
                    <input type="time" aria-label={`${day}, ${labels.end}`} value={w.end} onChange={(e) => change(w.key, { end: e.target.value })} className="input !w-36 !px-2.5" />
                    <button type="button" aria-label={`${day}, ${labels.remove}`} onClick={() => setRows(rows.filter((x) => x.key !== w.key))} className="rounded-full p-2.5 text-muted hover:bg-white/5 hover:text-ink"><X aria-hidden className="size-5" /></button>
                  </div>
                ))}
                {!mine.length && <p className="text-muted sm:pt-2">{labels.closed}</p>}
              </div>
              <button type="button" onClick={() => add(i + 1)} aria-label={`${day}, ${labels.add}`} className="btn btn-plain btn-small justify-self-start"><Plus aria-hidden className="size-4" />{labels.add}</button>
            </li>
          );
        })}
      </ul>
      <div className="mt-6"><Submit>{labels.save}</Submit></div>
    </ActionForm>
  );
}
