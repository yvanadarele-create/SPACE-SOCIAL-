"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { askBooking } from "@/app/actions";
import { formatDay, formatTime } from "@/lib/format";
import { AiAnswer } from "./assistants";
import { ActionForm, Input, Submit } from "./form";

const dayKey = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));

/** First the day, then the hour, always in the reader's own time zone. */
export function SlotPicker({ slots, tz, value, onPick, name = "startsAt" }: { slots: string[]; tz: string; value?: string; onPick?: (s: string) => void; name?: string }) {
  const t = useTranslations("booking"), locale = useLocale(), id = useId();
  const [own, setOwn] = useState("");
  const picked = value ?? own;
  const days = [...new Set(slots.map((s) => dayKey(s, tz)))];
  const [chosenDay, setDay] = useState(days[0]);
  const [all, setAll] = useState(false);
  const shownDay = picked && slots.includes(picked) ? dayKey(picked, tz) : chosenDay;
  const pick = (s: string) => { setOwn(s); setDay(dayKey(s, tz)); onPick?.(s); };
  if (!slots.length) return <p className="text-muted">{t("noTimes")}</p>;
  const visible = all ? days : days.slice(0, 7);
  if (shownDay && !visible.includes(shownDay)) visible.push(shownDay);
  const chip = "relative rounded-full border transition-colors hover:border-white/35 border-white/15 bg-white/5 px-3 py-2 text-center has-checked:border-snow has-checked:bg-snow has-checked:font-semibold has-checked:text-black has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-violet";
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-2 font-medium">{t("pickDay")}</legend>
        <div className="flex flex-wrap gap-2">
          {visible.map((d) => <label key={d} className={chip}><input type="radio" name={`${id}-day`} checked={d === shownDay} onChange={() => { setDay(d); setOwn(""); onPick?.(""); }} className="absolute inset-0 opacity-0" />{formatDay(slots.find((s) => dayKey(s, tz) === d)!, locale, tz)}</label>)}
          {!all && days.length > 7 && <button type="button" className="btn btn-quiet" onClick={() => setAll(true)}>{t("moreDays")}</button>}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-medium">{t("pickTime")}</legend>
        <div className="flex flex-wrap gap-2">
          {slots.filter((s) => dayKey(s, tz) === shownDay).map((s) => <label key={s} className={chip}><input type="radio" name={name} value={s} checked={picked === s} onChange={() => pick(s)} className="absolute inset-0 opacity-0" />{formatTime(s, locale, tz)}</label>)}
        </div>
        <p className="mt-2 text-sm text-muted">{t("tz", { tz: tz.replaceAll("_", " ") })}</p>
      </fieldset>
    </div>
  );
}
/** Turns "Tuesday evening" into free times to choose from. It fills in the form; only the person sends it. */
export function BookingAssistant({ mentorId, tz, onPick }: { mentorId: string; tz: string; onPick: (s: string) => void }) {
  const t = useTranslations("ai"), locale = useLocale();
  const [a, setA] = useState<{ slots: string[]; exact: boolean } | null>(null);
  return (
    <details className="rounded-2xl bg-white/5 px-4 py-3">
      <summary className="font-medium text-violet">{t("booking")}</summary>
      <ActionForm action={askBooking} hidden={{ mentorId, timezone: tz }} onSuccess={(d) => setA(d as never)} className="mt-3 space-y-3"><Input name="question" label={t("booking")} hint={t("bookingHint")} maxLength={500} /><Submit className="btn btn-plain btn-small">{t("findTime")}</Submit></ActionForm>
      {a && (
        <AiAnswer provider="rules">
          <p className="mb-2">{a.slots.length ? (a.exact ? t("exact") : t("notExact")) : t("noSlots")}</p>
          <div className="flex flex-wrap gap-2">{a.slots.map((s) => <button key={s} type="button" className="btn btn-plain btn-small" onClick={() => onPick(s)}>{formatDay(s, locale, tz)}, {formatTime(s, locale, tz)}</button>)}</div>
        </AiAnswer>
      )}
    </details>
  );
}
