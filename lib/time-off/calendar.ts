import { getBusinessDate } from "@/lib/date-time/event-time";
import { requireInteger, timeOffError } from "@/lib/time-off/validation";
import type { CalendarDate } from "@/types/time-off";

function requireYear(year: number): void {
  requireInteger(year, 1000);
  if (year > 9999) timeOffError("INVALID_DATE", "Calendar year is outside the supported MySQL DATE range.");
}

export function isLeapYear(year: number): boolean {
  requireYear(year);
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  requireYear(year);
  requireInteger(month, 1);
  if (month > 12) timeOffError("INVALID_DATE", "Calendar month is invalid.");
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function calendarDate(value: string): CalendarDate {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    timeOffError("INVALID_DATE", "Calendar date must use YYYY-MM-DD.");
  }
  const [year, month, day] = value.split("-").map(Number);
  if (day < 1 || day > daysInMonth(year, month)) timeOffError("INVALID_DATE", "Calendar date does not exist.");
  return value;
}

function utcDate(value: CalendarDate): Date {
  return new Date(`${calendarDate(value)}T00:00:00.000Z`);
}

/** MySQL DATE is not an event instant. Reject non-midnight values rather than shift/truncate. */
export function calendarDateFromDatabase(value: Date | string): CalendarDate {
  if (typeof value === "string") return calendarDate(value);
  if (!(value instanceof Date) || !Number.isFinite(value.getTime()) || value.getUTCHours()
    || value.getUTCMinutes() || value.getUTCSeconds() || value.getUTCMilliseconds()) {
    timeOffError("INVALID_DATE", "Expected a UTC-midnight database DATE value.");
  }
  return calendarDate(value.toISOString().slice(0, 10));
}

/** Explicit instant only: never call the global helper's implicit clock default. */
export function businessDateFromInstant(instant: Date): CalendarDate {
  if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) {
    timeOffError("INVALID_DATE", "A valid event instant is required.");
  }
  return calendarDate(getBusinessDate(instant));
}

export function compareCalendarDates(left: CalendarDate, right: CalendarDate): number {
  calendarDate(left);
  calendarDate(right);
  return left === right ? 0 : left < right ? -1 : 1;
}

export function addCalendarDays(value: CalendarDate, days: number): CalendarDate {
  requireInteger(days, -Number.MAX_SAFE_INTEGER);
  const date = utcDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  if (!Number.isFinite(date.getTime())) timeOffError("INVALID_DATE", "Calendar operation exceeds supported dates.");
  return calendarDateFromDatabase(date);
}

/** Difference of UTC date ordinals, not elapsed time between local/DST instants. */
export function calendarDaysBetween(from: CalendarDate, to: CalendarDate): number {
  return (utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000;
}

export function monthlyAnniversary(anchor: CalendarDate, monthOffset: number): CalendarDate {
  calendarDate(anchor);
  requireInteger(monthOffset);
  const [year, month, day] = anchor.split("-").map(Number);
  const target = requireInteger(year * 12 + month - 1 + monthOffset);
  const targetYear = Math.floor(target / 12), targetMonth = target % 12 + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return calendarDate(`${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`);
}

export function annualAnniversary(anchor: CalendarDate, yearOffset: number): CalendarDate {
  requireInteger(yearOffset);
  return monthlyAnniversary(anchor, requireInteger(yearOffset * 12));
}
