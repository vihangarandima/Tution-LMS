// Sri Lanka is UTC+05:30 all year, so a fixed offset is safe.
const OFFSET = 330 * 60_000;
const TZ = "Asia/Colombo";

export const monthOf = (d: Date) => new Date(d.getTime() + OFFSET).toISOString().slice(0, 7);
export const dayOf = (d: Date) => new Date(d.getTime() + OFFSET).toISOString().slice(0, 10);
export const isMonth = (m: unknown): m is string => typeof m === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
export function isDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) return false;
  return new Date(v + "T00:00:00Z").toISOString().slice(0, 10) === v;
}
export function addMonths(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
}
export function monthEndDay(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
}
/** First moment of the month in Sri Lanka. */
export const monthStart = (m: string) => new Date(m + "-01T00:00:00+05:30");
/** First moment of the day in Sri Lanka. */
export const dayStart = (day: string) => new Date(day + "T00:00:00+05:30");
/** First moment of the following day in Sri Lanka, for exclusive upper bounds. */
export const nextDayStart = (day: string) => new Date(dayStart(day).getTime() + 86_400_000);
/** Resolves a date-range filter, defaulting to the current month in Sri Lanka time. */
export function resolvePeriod(fromParam?: unknown, toParam?: unknown, now = new Date()) {
  const m = monthOf(now);
  let from = isDay(fromParam) ? fromParam : `${m}-01`;
  let to = isDay(toParam) ? toParam : monthEndDay(m);
  if (from > to) [from, to] = [to, from];
  return { from, to };
}
export const monthName = (m: string) =>
  new Date(m + "-15T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const showTime = (d: Date | string) =>
  new Date(d).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ });
export const showClock = (d: Date | string) => new Date(d).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ });
export const showDay = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });
export const showDate = (d: Date | string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
/** Value of <input type="datetime-local">, read as Sri Lanka time. */
export function parseLocal(v: string): Date | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)) return null;
  const d = new Date(v + ":00+05:30");
  return isNaN(d.getTime()) ? null : d;
}

export const mins = (n: number) => `${n} minute${n === 1 ? "" : "s"}`;
export const JOIN_EARLY_MIN = 30;
export function joinState(startsAt: Date, durationMin: number, now = new Date()): "early" | "open" | "over" {
  const start = startsAt.getTime();
  if (now.getTime() < start - JOIN_EARLY_MIN * 60_000) return "early";
  return now.getTime() > start + (durationMin + 30) * 60_000 ? "over" : "open";
}
