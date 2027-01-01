import { DateTime } from "luxon";

export const isTimezone = (tz: string) => DateTime.local().setZone(tz).isValid;

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function minutesToClock(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
export function clockToMinutes(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
}

export type Window = { weekday: number; startMinute: number; endMinute: number };
export type Busy = { startsAt: Date; endsAt: Date };

/**
 * Free start times, worked out in the mentor's own timezone so that daylight
 * saving changes never shift a mentor's stated hours.
 */
export function freeSlots(opts: {
  windows: Window[]; daysOff: string[]; busy: Busy[]; timezone: string;
  durationMinutes: number; minNoticeHours: number; now: Date; days: number;
}): Date[] {
  const { windows, daysOff, busy, timezone, durationMinutes, minNoticeHours, now, days } = opts;
  const earliest = now.getTime() + minNoticeHours * HOUR;
  const off = new Set(daysOff);
  const out = new Map<number, Date>();
  const today = DateTime.fromJSDate(now, { zone: timezone }).startOf("day");
  for (let d = 0; d < days; d++) {
    const day = today.plus({ days: d });
    if (off.has(day.toISODate()!)) continue;
    for (const w of windows) {
      if (w.weekday !== day.weekday) continue;
      for (let m = w.startMinute; m + durationMinutes <= w.endMinute; m += durationMinutes) {
        const start = day.set({ hour: Math.floor(m / 60), minute: m % 60 });
        // A clock time skipped by a daylight saving change does not exist that day.
        if (start.hour * 60 + start.minute !== m) continue;
        const s = start.toMillis();
        const e = s + durationMinutes * 60_000;
        if (s < earliest) continue;
        if (busy.some((b) => b.startsAt.getTime() < e && b.endsAt.getTime() > s)) continue;
        out.set(s, new Date(s));
      }
    }
  }
  return [...out.values()].sort((a, b) => a.getTime() - b.getTime());
}
