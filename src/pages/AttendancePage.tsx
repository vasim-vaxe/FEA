import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, LogIn, LogOut, Calendar, AlertCircle, Search, ArrowUpRight } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/StatCard';
import {
  formatDisplayDate,
  formatISTTime,
  formatMinutesToHours,
  getISTDateString,
  getMonthKey,
} from '../utils/date';

export function AttendancePage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const isAdmin = session?.profile.role === 'admin';
  const today = getISTDateString();

  const [selectedMonth, setSelectedMonth] = useState(() => getMonthKey(today));
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedEmpId, setSelectedEmpId] = useState<string>('ALL');
  const [empSearch, setEmpSearch] = useState<string>('');
  const [breakInput] = useState<number>(30);
  const [confirmAction, setConfirmAction] = useState<'checkin' | 'checkout' | null>(null);
  const [busy, setBusy] = useState(false);

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([getMonthKey(today)]);
    const [cy, cm] = getMonthKey(today).split('-').map(Number);
    for (let i = 1; i < 6; i++) {
      const dt = new Date(Date.UTC(cy, cm - 1 - i, 1));
      keys.add(dt.toISOString().slice(0, 7));
    }
    for (const a of dataset.attendance) {
      keys.add(getMonthKey(a.work_date));
    }
    return Array.from(keys)
      .sort((a, b) => b.localeCompare(a))
      .map((k) => {
        const [y, m] = k.split('-').map(Number);
        const label = new Intl.DateTimeFormat('en-IN', {
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(Date.UTC(y, m - 1, 1)));
        return { value: k, label };
      });
  }, [today, dataset.attendance]);

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );

  const todayRecord = useMemo(
    () =>
      !isAdmin && session?.employee
        ? dataset.attendance.find(
            (a) => a.employee_id === session.employee!.id && a.work_date === today
          ) ?? null
        : null,
    [dataset.attendance, isAdmin, session, today]
  );

  const filteredRecords = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return dataset.attendance
      .filter((a) => {
        if (selectedDate && a.work_date !== selectedDate) return false;
        if (!selectedDate && selectedMonth !== 'ALL' && getMonthKey(a.work_date) !== selectedMonth) {
          return false;
        }
        if (isAdmin && selectedEmpId !== 'ALL' && a.employee_id !== selectedEmpId) return false;
        if (isAdmin && q) {
          const emp = empMap.get(a.employee_id);
          if (
            !emp?.full_name.toLowerCase().includes(q) &&
            !emp?.employee_code.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.work_date.localeCompare(a.work_date));
  }, [dataset.attendance, selectedDate, selectedMonth, isAdmin, selectedEmpId, empSearch, empMap]);

  const monthlySummary = useMemo(() => {
    const totalDays = filteredRecords.length;
    const totalMinutes = filteredRecords.reduce((acc, a) => acc + (a.total_working_minutes || 0), 0);
    const lateDays = filteredRecords.filter((a) => a.is_late).length;
    const earlyDays = filteredRecords.filter((a) => a.is_early_departure).length;
    return { totalDays, totalMinutes, lateDays, earlyDays };
  }, [filteredRecords]);

  const executeAttendanceAction = async () => {
    if (!session || !confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === 'checkin') {
        await dataService.checkIn(session);
        showToast('Checked in at ' + formatISTTime(new Date().toISOString()), 'success');
        await refreshData();
        setConfirmAction(null);
      } else if (confirmAction === 'checkout' && todayRecord) {
        await dataService.checkOut(session, todayRecord.id, breakInput);
        showToast('Checked out! Please submit your daily production.', 'success');
        await refreshData();
        setConfirmAction(null);
        navigate('/production');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
            {isAdmin ? 'Staff Attendance' : 'My Attendance'}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isAdmin
              ? 'View daily check-ins or tap any staff name to open their monthly calendar.'
              : 'Tap Check In when you start work and Check Out when you finish.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employee or ID..."
                className="pl-8 pr-3 text-xs bg-white border border-[#E5E7EB] rounded-lg min-h-[44px] sm:min-h-[36px] text-[#111827]"
              />
            </div>
          )}
          <select
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setSelectedDate('');
            }}
            className="text-xs font-medium bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[44px] sm:min-h-[36px] text-[#111827] focus:outline-none focus:border-[#2563EB]"
            aria-label="Filter by month"
          >
            <option value="ALL">All months</option>
            {monthOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {isAdmin && (
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[44px] sm:min-h-[36px] text-[#111827]"
              title="Filter by specific date"
            />
          )}
          {isAdmin && (
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[44px] sm:min-h-[36px] text-[#111827]"
            >
              <option value="ALL">All employees</option>
              {dataset.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.employee_code} — {e.full_name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Employee Touch-Friendly Check-In / Check-Out Card */}
      {!isAdmin && (
        <div className="bg-[#111827] text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-white/70">Today&apos;s Status ({formatDisplayDate(today)})</div>
            <div className="mt-1 text-sm font-semibold text-white">
              {!todayRecord && 'Not checked in yet'}
              {todayRecord && !todayRecord.check_out_at && `Checked in at ${formatISTTime(todayRecord.check_in_at)}`}
              {todayRecord &&
                todayRecord.check_out_at &&
                `Completed • ${formatMinutesToHours(todayRecord.total_working_minutes)} worked`}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {!todayRecord && (
              <button
                onClick={() => setConfirmAction('checkin')}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] sm:min-h-[40px] rounded-xl bg-white hover:bg-white/90 text-[#111827] text-sm sm:text-xs font-medium transition-colors disabled:opacity-50"
              >
                <LogIn className="w-4 h-4" /> Check In Now
              </button>
            )}
            {todayRecord && !todayRecord.check_out_at && (
              <button
                onClick={() => setConfirmAction('checkout')}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] sm:min-h-[40px] rounded-xl bg-white hover:bg-white/90 text-[#111827] text-sm sm:text-xs font-medium transition-colors disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" /> Check Out
              </button>
            )}
          </div>
        </div>
      )}

      {/* 4 Simple Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Days Worked</span>
            <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {monthlySummary.totalDays}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Days checked in</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Total Hours</span>
            <div className="w-7 h-7 rounded-lg bg-[#F0FDF4] text-[#16A34A] flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {formatMinutesToHours(monthlySummary.totalMinutes)}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Net work time</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Days Late</span>
            <div className="w-7 h-7 rounded-lg bg-[#FFFBEB] text-[#D97706] flex items-center justify-center">
              <AlertCircle className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#D97706] tabular-nums">
            {monthlySummary.lateDays}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Arrived late</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Left Early</span>
            <div className="w-7 h-7 rounded-lg bg-[#F4F6F8] text-[#64748B] flex items-center justify-center">
              <LogOut className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {monthlySummary.earlyDays}
          </div>
          <p className="mt-0.5 text-[11px] text-[#64748B]">Left before shift end</p>
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No attendance records"
          description="No check-ins recorded for the selected month."
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="md:hidden space-y-2.5">
            {filteredRecords.map((rec) => {
              const emp = empMap.get(rec.employee_id);
              return (
                <div
                  key={rec.id}
                  className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-[#111827]">
                        {formatDisplayDate(rec.work_date)}
                      </div>
                      {isAdmin && (
                        <div className="text-[11px] text-[#2563EB] font-medium">
                          <Link to={`/attendance/${rec.employee_id}`}>
                            {emp?.full_name} ({emp?.employee_code}) &rarr;
                          </Link>
                        </div>
                      )}
                    </div>
                    {rec.is_late ? (
                      <StatusBadge status="LATE" label={`Late ${rec.late_minutes}m`} />
                    ) : (
                      <StatusBadge status="ON_TIME" />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#E5E7EB] text-[11px]">
                    <div>
                      <span className="text-[#64748B] block">In</span>
                      <span className="font-mono font-medium text-[#111827]">
                        {formatISTTime(rec.check_in_at)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Out</span>
                      <span className="font-mono font-medium text-[#111827]">
                        {rec.check_out_at ? formatISTTime(rec.check_out_at) : 'Active'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[#64748B] block">Hours</span>
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {rec.check_out_at ? formatMinutesToHours(rec.total_working_minutes) : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    {isAdmin && <th className="px-4 py-2.5">Staff Member</th>}
                    <th className="px-4 py-2.5">Arrived</th>
                    <th className="px-4 py-2.5">Left</th>
                    <th className="px-4 py-2.5 text-right">Break</th>
                    <th className="px-4 py-2.5 text-right">Total Worked</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredRecords.map((rec) => {
                    const emp = empMap.get(rec.employee_id);
                    return (
                      <tr key={rec.id} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="px-4 py-3 font-medium text-[#111827] whitespace-nowrap">
                          {formatDisplayDate(rec.work_date)}
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3">
                            <Link
                              to={`/attendance/${rec.employee_id}`}
                              className="inline-flex items-center gap-1 font-medium text-[#111827] hover:text-[#2563EB]"
                            >
                              <span>{emp?.full_name ?? '—'}</span>
                              <span className="font-mono text-[11px] text-[#64748B]">
                                {emp?.employee_code}
                              </span>
                              <ArrowUpRight className="w-3 h-3 text-[#2563EB]" />
                            </Link>
                          </td>
                        )}
                        <td className="px-4 py-3 font-mono text-[11px] text-[#111827]">
                          {formatISTTime(rec.check_in_at)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#64748B]">
                          {rec.check_out_at ? (
                            formatISTTime(rec.check_out_at)
                          ) : (
                            <span className="font-sans text-[#16A34A] font-medium">Working now</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#64748B]">
                          {rec.break_minutes}m
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#111827]">
                          {rec.check_out_at ? formatMinutesToHours(rec.total_working_minutes) : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {rec.is_late ? (
                              <StatusBadge status="LATE" label={`Late ${rec.late_minutes}m`} />
                            ) : (
                              <StatusBadge status="ON_TIME" />
                            )}
                            {rec.is_early_departure && (
                              <StatusBadge status="EARLY" label={`Early ${rec.early_departure_minutes}m`} />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction === 'checkin' ? 'Confirm Check-In' : 'Confirm Check-Out'}
        description={
          confirmAction === 'checkin'
            ? `Record your check-in for ${formatDisplayDate(today)} in Asia/Kolkata (IST)?`
            : `Record your check-out with ${breakInput} minutes break deducted?`
        }
        confirmLabel={confirmAction === 'checkin' ? 'Check In' : 'Check Out'}
        loading={busy}
        onConfirm={executeAttendanceAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
