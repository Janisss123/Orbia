// All ORBIA calendar logic runs in UTC. A "date" is a YYYY-MM-DD string.

/** Challenge #1 was published on this UTC date. */
export const ORBIA_EPOCH = '2026-11-27';

/**
 * A challenge that was started before 00:00 UTC may still be finished for this
 * many minutes after the reset, so nobody loses a run to the clock mid-question.
 * New attempts always target the current UTC date.
 */
export const GRACE_MINUTES = 60;

const DAY_MS = 86_400_000;

export function isDateString(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function dateToMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  return new Date(dateToMs(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateToMs(to) - dateToMs(from)) / DAY_MS);
}

export function challengeNumber(date: string): number {
  return daysBetween(ORBIA_EPOCH, date) + 1;
}

/** The next 00:00 UTC after `now`. */
export function nextResetAt(now: Date): Date {
  return new Date(dateToMs(utcDate(now)) + DAY_MS);
}

/** True while an attempt for `date` may still receive answers. */
export function isAttemptOpen(date: string, now: Date): boolean {
  const closesAt = dateToMs(date) + DAY_MS + GRACE_MINUTES * 60_000;
  return now.getTime() >= dateToMs(date) && now.getTime() < closesAt;
}
