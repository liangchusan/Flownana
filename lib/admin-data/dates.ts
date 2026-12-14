const LA = "America/Los_Angeles";
const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: LA, year: "numeric", month: "2-digit", day: "2-digit" });
const dayMs = 86_400_000;

export function formatLosAngelesDate(date: Date): string {
  const parts = formatter.formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function isValidDateString(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const time = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === s;
}
function dayNumber(s: string): number {
  if (!isValidDateString(s)) throw new RangeError("Invalid calendar date");
  return Date.parse(`${s}T00:00:00Z`) / dayMs;
}
function dateString(day: number): string { return new Date(day * dayMs).toISOString().slice(0, 10); }
export function enumerateDays(startDate: string, endDate: string): string[] {
  const start = dayNumber(startDate), end = dayNumber(endDate);
  if (end < start || end - start > 3660) throw new RangeError("Invalid date range");
  return Array.from({ length: end - start + 1 }, (_, i) => dateString(start + i));
}
export function lastNCompleteDaysInLA(n: number, now = new Date()) {
  if (!Number.isInteger(n) || n < 1 || n > 3661) throw new RangeError("Invalid number of days");
  const today = dayNumber(formatLosAngelesDate(now));
  return { startDate: dateString(today - n), endDate: dateString(today - 1) };
}
export function previousEqualRange(startDate: string, endDate: string) {
  const start = dayNumber(startDate), end = dayNumber(endDate);
  if (end < start || end - start > 3660) throw new RangeError("Invalid date range");
  return { startDate: dateString(start - (end - start + 1)), endDate: dateString(start - 1) };
}
export function addDaysToDateString(dateStr: string, offsetDays: number): string {
  if (!Number.isInteger(offsetDays)) throw new RangeError("Invalid day offset");
  return dateString(dayNumber(dateStr) + offsetDays);
}
function midnightUtc(day: number): Date {
  // LA midnight always falls between 07:00 and 08:00 UTC on the same date.
  const target = dateString(day);
  let low = day * dayMs, high = low + dayMs;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (formatLosAngelesDate(new Date(mid)) < target) low = mid;
    else high = mid;
  }
  return new Date(high);
}
export function losAngelesDayRangeToUtc(startDate: string, endDate: string) {
  const start = dayNumber(startDate), end = dayNumber(endDate);
  if (end < start || end - start > 3660) throw new RangeError("Invalid date range");
  return { startUtc: midnightUtc(start), endUtc: midnightUtc(end + 1) };
}
