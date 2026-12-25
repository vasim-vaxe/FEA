export const COMPANY_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns YYYY-MM-DD in Asia/Kolkata timezone for a given Date (default now).
 */
export function getISTDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: COMPANY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Returns current time in Asia/Kolkata formatted as HH:mm:ss
 */
export function getISTTimeString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Formats an ISO timestamp in Asia/Kolkata timezone (e.g. "24 Dec 2026, 09:15 AM IST").
 */
export function formatISTDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: COMPANY_TIMEZONE,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d) + ' IST'
  );
}

/**
 * Formats an ISO timestamp as time only in Asia/Kolkata (e.g. "09:15 AM").
 */
export function formatISTTime(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: COMPANY_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

/**
 * Formats a YYYY-MM-DD date string nicely (e.g. "24 Dec 2026").
 */
export function formatDisplayDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: COMPANY_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

/**
 * Converts minutes to "Xh Ym" format.
 */
export function formatMinutesToHours(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

/**
 * Converts "HH:mm" or "HH:mm:ss" to minutes since midnight.
 */
export function timeStringToMinutes(timeStr: string): number {
  const [h = '0', m = '0'] = timeStr.split(':');
  return Number(h) * 60 + Number(m);
}

/**
 * Computes late arrival minutes relative to shift_start_time in Asia/Kolkata.
 * Grace period: 5 minutes.
 */
export function computeLateArrival(checkInIso: string, shiftStartTime: string): { isLate: boolean; lateMinutes: number } {
  const istTime = getISTTimeString(new Date(checkInIso));
  const checkInMins = timeStringToMinutes(istTime);
  const shiftStartMins = timeStringToMinutes(shiftStartTime);
  const diff = checkInMins - shiftStartMins;
  if (diff > 5) {
    return { isLate: true, lateMinutes: diff };
  }
  return { isLate: false, lateMinutes: 0 };
}

/**
 * Computes early departure minutes relative to shift_end_time in Asia/Kolkata.
 */
export function computeEarlyDeparture(checkOutIso: string, shiftEndTime: string): { isEarly: boolean; earlyMinutes: number } {
  const istTime = getISTTimeString(new Date(checkOutIso));
  const checkOutMins = timeStringToMinutes(istTime);
  const shiftEndMins = timeStringToMinutes(shiftEndTime);
  const diff = shiftEndMins - checkOutMins;
  if (diff > 5) {
    return { isEarly: true, earlyMinutes: diff };
  }
  return { isEarly: false, earlyMinutes: 0 };
}

/**
 * Returns YYYY-MM for a date string.
 */
export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

/**
 * Returns start and end YYYY-MM-DD for the current week (Monday - Sunday) in IST.
 */
export function getCurrentWeekRangeIST(): { start: string; end: string } {
  const todayStr = getISTDateString();
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun, 1=Mon...
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const mon = new Date(dt);
  mon.setUTCDate(dt.getUTCDate() + diffToMon);
  const sun = new Date(mon);
  sun.setUTCDate(mon.getUTCDate() + 6);
  return {
    start: mon.toISOString().slice(0, 10),
    end: sun.toISOString().slice(0, 10),
  };
}
