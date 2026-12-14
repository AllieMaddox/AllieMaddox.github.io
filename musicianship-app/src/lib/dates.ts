/**
 * Challenge calendar logic.
 *
 * All dates are handled as local calendar-date strings ("YYYY-MM-DD"). Day arithmetic is done on
 * UTC midnight timestamps built from the date parts, so daylight-saving shifts and time-zone
 * changes never move a date or change a day count.
 */

export const CHALLENGE_START = '2027-01-01';
export const CHALLENGE_END = '2027-12-31';
export const CHALLENGE_DAYS = 365;

const MS_PER_DAY = 86_400_000;
const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidYmd(s: string): boolean {
  const m = YMD_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function toUtcMs(ymd: string): number {
  const m = YMD_RE.exec(ymd);
  if (!m) throw new Error(`Invalid date: ${ymd}`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function fromUtcMs(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** The learner's current local calendar date. */
export function localYmd(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(ymd: string, days: number): string {
  return fromUtcMs(toUtcMs(ymd) + days * MS_PER_DAY);
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / MS_PER_DAY);
}

/**
 * Challenge day (1..365) for a date, determined by calendar date only.
 * Returns 0 before the challenge starts and null after it ends.
 */
export function challengeDay(ymd: string, start: string = CHALLENGE_START): number | null {
  const n = daysBetween(start, ymd) + 1;
  if (n < 1) return 0;
  if (n > CHALLENGE_DAYS) return null;
  return n;
}

export function dateForChallengeDay(day: number, start: string = CHALLENGE_START): string {
  if (!Number.isInteger(day) || day < 1 || day > CHALLENGE_DAYS) throw new Error(`Day out of range: ${day}`);
  return addDays(start, day - 1);
}

export function allChallengeDates(start: string = CHALLENGE_START): string[] {
  return Array.from({ length: CHALLENGE_DAYS }, (_, i) => addDays(start, i));
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(ymd: string): number {
  return new Date(toUtcMs(ymd)).getUTCDay();
}

export function lastDayOfMonth(ymd: string): string {
  const [y, m] = ymd.split('-').map(Number);
  return fromUtcMs(Date.UTC(y, m, 0));
}

export function isLastDayOfMonth(ymd: string): boolean {
  return lastDayOfMonth(ymd) === ymd;
}

export function monthKey(ymd: string): string {
  return ymd.slice(0, 7);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function monthName(monthIndex0: number): string {
  return MONTHS[monthIndex0];
}

export function formatLong(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${WEEKDAYS[weekday(ymd)]}, ${MONTHS[m - 1]} ${d}, ${y}`;
}

export function formatShort(ymd: string): string {
  const [, m, d] = ymd.split('-').map(Number);
  return `${MONTHS[m - 1].slice(0, 3)} ${d}`;
}

export function weekdayShort(ymd: string): string {
  return WEEKDAYS[weekday(ymd)].slice(0, 3);
}

/** Monday-start week containing the date. */
export function weekStart(ymd: string): string {
  const wd = weekday(ymd);
  return addDays(ymd, -((wd + 6) % 7));
}

export type AssessmentKind = 'weekly' | 'monthly' | 'quarterly' | 'final';

/**
 * Scheduled assessment for a date, if any. Larger assessments replace smaller ones on the same day:
 * final (Dec 31) > quarterly (Mar 31, Jun 30, Sep 30) > monthly (last day of month) > weekly (Sunday).
 */
export function scheduledAssessment(ymd: string, start: string = CHALLENGE_START): AssessmentKind | null {
  const day = challengeDay(ymd, start);
  if (!day) return null;
  if (day === CHALLENGE_DAYS) return 'final';
  if (isLastDayOfMonth(ymd)) {
    const m = Number(ymd.slice(5, 7));
    return m % 3 === 0 ? 'quarterly' : 'monthly';
  }
  if (weekday(ymd) === 0 && day >= 7) return 'weekly';
  return null;
}

export function upcomingAssessments(fromYmd: string, count: number, start: string = CHALLENGE_START): { date: string; kind: AssessmentKind }[] {
  const out: { date: string; kind: AssessmentKind }[] = [];
  let d = daysBetween(start, fromYmd) < 0 ? start : fromYmd;
  while (out.length < count && challengeDay(d, start) !== null) {
    const k = scheduledAssessment(d, start);
    if (k) out.push({ date: d, kind: k });
    d = addDays(d, 1);
  }
  return out;
}
