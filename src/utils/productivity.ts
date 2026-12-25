import type { AttendanceRecord, ProductionEntry } from '../types/database';

export interface ProductivityMetrics {
  approvedTons: number;
  pendingTons: number;
  rejectedTons: number;
  submittedTons: number;
  actualWorkingMinutes: number;
  actualWorkingHours: number;
  tonsPerHour: number;
}

/**
 * Calculates official productivity metrics.
 *
 * CRITICAL BUSINESS RULES:
 * 1. Only APPROVED entries count toward official approvedTons & tonsPerHour.
 * 2. Working hours come strictly from unique daily `attendance` records
 *    (never multiplied by the number of projects worked on that day),
 *    preventing double-counting when an employee works on multiple projects in one day.
 */
export function calculateProductivity(
  entries: ProductionEntry[],
  attendance: AttendanceRecord[]
): ProductivityMetrics {
  let approvedTons = 0;
  let pendingTons = 0;
  let rejectedTons = 0;

  for (const entry of entries) {
    const tons = Number(entry.tons_completed) || 0;
    if (entry.status === 'APPROVED') {
      approvedTons += tons;
    } else if (entry.status === 'PENDING') {
      pendingTons += tons;
    } else if (entry.status === 'REJECTED') {
      rejectedTons += tons;
    }
  }

  // Deduplicate attendance by (employee_id, work_date) just in case
  const uniqueDays = new Map<string, number>();
  for (const att of attendance) {
    const key = `${att.employee_id}::${att.work_date}`;
    const mins = Number(att.total_working_minutes) || 0;
    const prev = uniqueDays.get(key) ?? 0;
    if (mins > prev) {
      uniqueDays.set(key, mins);
    }
  }

  let actualWorkingMinutes = 0;
  for (const mins of uniqueDays.values()) {
    actualWorkingMinutes += mins;
  }

  const actualWorkingHours = actualWorkingMinutes / 60;
  const tonsPerHour = actualWorkingHours > 0 ? approvedTons / actualWorkingHours : 0;

  return {
    approvedTons: roundTons(approvedTons),
    pendingTons: roundTons(pendingTons),
    rejectedTons: roundTons(rejectedTons),
    submittedTons: roundTons(approvedTons + pendingTons + rejectedTons),
    actualWorkingMinutes,
    actualWorkingHours: Number(actualWorkingHours.toFixed(2)),
    tonsPerHour: Number(tonsPerHour.toFixed(3)),
  };
}

export function roundTons(value: number): number {
  return Number(value.toFixed(3));
}

export function formatTons(value: number): string {
  return `${Number(value || 0).toFixed(2)} MT`;
}
