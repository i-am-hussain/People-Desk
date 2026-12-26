/** Office hours start/end in HH:mm (local time). Configurable via env. */
export const OFFICE_START_MINUTES = 9 * 60; // 09:00
export const OFFICE_END_MINUTES = 20 * 60; // 20:00
export const LATE_GRACE_MINUTES = 15; // allowed late grace window

/** Convert a Date to minutes-since-midnight in local time. */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** True when the given date falls within office hours. */
export function isWithinOfficeHours(date: Date): boolean {
  const minutes = minutesOfDay(date);
  return minutes >= OFFICE_START_MINUTES && minutes <= OFFICE_END_MINUTES;
}

/** Minutes the given date is past the office start (0 if on time or early). */
export function minutesLate(date: Date): number {
  const minutes = minutesOfDay(date);
  const late = minutes - OFFICE_START_MINUTES;
  return late > 0 ? late : 0;
}

/** Convert a stored Date (UTC midnight) to a YYYY-MM-DD string. */
export function toDateOnly(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

/** Parse a YYYY-MM-DD string into a UTC-midnight Date. */
export function fromDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** Current calendar date in the server's local timezone, as YYYY-MM-DD. */
export function localDateString(date: Date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

/** Inclusive number of calendar days between two YYYY-MM-DD strings. */
export function inclusiveDays(startDate: string, endDate: string): number {
  const start = Date.parse(`${startDate}T00:00:00.000Z`);
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  return Math.round((end - start) / 86400000) + 1;
}

/** Parse "8h", "30m", "7d" or a number of seconds into milliseconds. */
export function durationToMs(value: string, fallbackMs = 8 * 60 * 60 * 1000): number {
  const match = /^(\d+)\s*([smhd])$/i.exec(value.trim());
  if (!match) {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : fallbackMs;
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const factor = unit === 's' ? 1000 : unit === 'm' ? 60000 : unit === 'h' ? 3600000 : 86400000;
  return amount * factor;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86400000);
}
