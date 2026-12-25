import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Clock,
  AlertCircle,
  Edit2,
  Plus,
  FileSpreadsheet,
  FileText,
  X,
  CheckCircle2,
  CalendarOff,
  UserX,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { AttendanceRecord } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  formatDisplayDate,
  formatISTTime,
  formatMinutesToHours,
  getISTDateString,
  getMonthKey,
} from '../utils/date';

function isoToISTTimeInput(iso?: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso));
}

export function EmployeeAttendanceDetailPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();

  const today = getISTDateString();
  const [selectedMonth, setSelectedMonth] = useState(() => getMonthKey(today));

  // Correction modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [workDate, setWorkDate] = useState(today);
  const [checkInTime, setCheckInTime] = useState('09:00');
  const [checkOutTime, setCheckOutTime] = useState('18:00');
  const [breakMinutes, setBreakMinutes] = useState(30);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const employee = useMemo(
    () => dataset.employees.find((e) => e.id === employeeId) ?? null,
    [dataset.employees, employeeId]
  );

  const monthRecords = useMemo(() => {
    if (!employee) return [];
    return dataset.attendance
      .filter((a) => a.employee_id === employee.id && getMonthKey(a.work_date) === selectedMonth)
      .sort((a, b) => b.work_date.localeCompare(a.work_date));
  }, [dataset.attendance, employee, selectedMonth]);

  const recordByDate = useMemo(
    () => new Map(monthRecords.map((r) => [r.work_date, r])),
    [monthRecords]
  );

  const approvedLeaves = useMemo(() => {
    if (!employee) return [];
    return dataset.leaveRequests.filter(
      (l) => l.employee_id === employee.id && l.status === 'APPROVED'
    );
  }, [dataset.leaveRequests, employee]);

  const isDateOnLeave = (dateStr: string) =>
    approvedLeaves.some((l) => l.start_date <= dateStr && l.end_date >= dateStr);

  // Build calendar days for selectedMonth
  const calendarDays = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    if (!y || !m) return { leadingEmpty: 0, days: [] as { dateStr: string; day: number; status: string; rec?: AttendanceRecord }[] };
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const leadingEmpty = firstDay.getUTCDay(); // 0=Sun

    const days: { dateStr: string; day: number; status: string; rec?: AttendanceRecord }[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      const rec = recordByDate.get(dateStr);
      let status = 'upcoming';
      if (rec) {
        status = rec.is_late ? 'late' : 'present';
      } else if (isDateOnLeave(dateStr)) {
        status = 'leave';
      } else if (dow === 0) {
        status = 'sunday';
      } else if (dateStr < today) {
        status = 'absent';
      }
      days.push({ dateStr, day: d, status, rec });
    }
    return { leadingEmpty, days };
  }, [selectedMonth, recordByDate, approvedLeaves, today]);

  const stats = useMemo(() => {
    const presentDays = monthRecords.length;
    const lateDays = monthRecords.filter((r) => r.is_late).length;
    const totalMinutes = monthRecords.reduce((s, r) => s + (r.total_working_minutes || 0), 0);
    const leaveDays = calendarDays.days.filter((d) => d.status === 'leave').length;
    const absentDays = calendarDays.days.filter((d) => d.status === 'absent').length;
    return { presentDays, lateDays, totalMinutes, leaveDays, absentDays };
  }, [monthRecords, calendarDays]);

  const openCorrection = (dateStr: string, rec?: AttendanceRecord) => {
    setEditingId(rec?.id);
    setWorkDate(dateStr);
    setCheckInTime(rec ? isoToISTTimeInput(rec.check_in_at) : '09:00');
    setCheckOutTime(rec?.check_out_at ? isoToISTTimeInput(rec.check_out_at) : '18:00');
    setBreakMinutes(rec ? rec.break_minutes : 30);
    setReason('');
    setModalOpen(true);
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !employee) return;
    if (!reason.trim()) {
      showToast('A correction reason is mandatory.', 'error');
      return;
    }
    setBusy(true);
    try {
      await dataService.correctAttendance(session, {
        attendanceId: editingId,
        employeeId: employee.id,
        workDate,
        checkInTime,
        checkOutTime: checkOutTime || undefined,
        breakMinutes,
        reason,
      });
      await refreshData();
      setModalOpen(false);
      showToast('Attendance corrected and logged to audit trail.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Correction failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportExcel = () => {
    if (!employee) return;
    const cols = ['Date', 'Check In', 'Check Out', 'Break (m)', 'Working Hours', 'Punctuality', 'Notes'];
    const rows = monthRecords.map((r) => [
      formatDisplayDate(r.work_date),
      formatISTTime(r.check_in_at),
      r.check_out_at ? formatISTTime(r.check_out_at) : 'Active',
      r.break_minutes,
      r.check_out_at ? formatMinutesToHours(r.total_working_minutes) : '—',
      r.is_late ? `Late (${r.late_minutes}m)` : 'On Time',
      r.notes || '',
    ]);
    const ws = XLSX.utils.aoa_to_sheet([cols, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Attendance');
    XLSX.writeFile(wb, `${employee.employee_code}_attendance_${selectedMonth}.xlsx`);
    showToast('Individual Excel attendance report exported.', 'success');
  };

  const exportPDF = () => {
    if (!employee) return;
    const doc = new jsPDF();
    doc.setFontSize(13);
    doc.text(`${employee.full_name} (${employee.employee_code}) — Attendance (${selectedMonth})`, 14, 16);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(
      `Present: ${stats.presentDays}d | Absent: ${stats.absentDays}d | Leave: ${stats.leaveDays}d | Late: ${stats.lateDays}d | Total: ${formatMinutesToHours(stats.totalMinutes)}`,
      14,
      23
    );
    autoTable(doc, {
      head: [['Date', 'Check In', 'Check Out', 'Break', 'Hours', 'Status', 'Notes']],
      body: monthRecords.map((r) => [
        formatDisplayDate(r.work_date),
        formatISTTime(r.check_in_at),
        r.check_out_at ? formatISTTime(r.check_out_at) : 'Active',
        `${r.break_minutes}m`,
        r.check_out_at ? formatMinutesToHours(r.total_working_minutes) : '—',
        r.is_late ? `Late (${r.late_minutes}m)` : 'On Time',
        r.notes || '—',
      ]),
      startY: 29,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [17, 24, 39] },
    });
    doc.save(`${employee.employee_code}_attendance_${selectedMonth}.pdf`);
    showToast('Individual PDF attendance report exported.', 'success');
  };

  if (!employee) {
    return (
      <div className="space-y-4">
        <Link to="/attendance" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB]">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Attendance
        </Link>
        <div className="bg-white rounded-xl border border-[#E5E7EB] p-8 text-center text-sm text-[#64748B]">
          Employee not found.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            to="/attendance"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All Attendance
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
              {employee.full_name}
            </h1>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#EFF6FF] text-[#2563EB] border border-[#BFDBFE]">
              {employee.employee_code}
            </span>
            <StatusBadge status={employee.status} />
          </div>
          <p className="text-xs text-[#64748B]">
            {employee.designation} • {employee.email} • {employee.phone} • Shift{' '}
            {employee.shift_start_time.slice(0, 5)}–{employee.shift_end_time.slice(0, 5)} IST
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[38px]"
          />
          <button
            onClick={() => openCorrection(today, recordByDate.get(today))}
            className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" /> Correct / Add Entry
          </button>
          <button
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#111827]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" /> Excel
          </button>
          <button
            onClick={exportPDF}
            className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* 5-KPI Strip */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-x divide-y lg:divide-y-0 divide-[#E5E7EB]">
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Present days</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
          </div>
          <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
            {stats.presentDays}
          </div>
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Absent days</span>
            <UserX className="w-3.5 h-3.5 text-[#DC2626]" />
          </div>
          <div className="mt-1 text-xl font-semibold text-[#DC2626] tabular-nums">
            {stats.absentDays}
          </div>
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Leave days</span>
            <CalendarOff className="w-3.5 h-3.5 text-[#2563EB]" />
          </div>
          <div className="mt-1 text-xl font-semibold text-[#2563EB] tabular-nums">
            {stats.leaveDays}
          </div>
        </div>
        <div className="p-4">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Late arrivals</span>
            <AlertCircle className="w-3.5 h-3.5 text-[#D97706]" />
          </div>
          <div className="mt-1 text-xl font-semibold text-[#D97706] tabular-nums">
            {stats.lateDays}
          </div>
        </div>
        <div className="p-4 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Total hours</span>
            <Clock className="w-3.5 h-3.5 text-[#64748B]" />
          </div>
          <div className="mt-1 text-xl font-semibold text-[#111827] tabular-nums">
            {formatMinutesToHours(stats.totalMinutes)}
          </div>
        </div>
      </div>

      {/* Monthly Attendance Calendar */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#2563EB]" /> Monthly Calendar ({selectedMonth})
          </h2>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B]">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-[#DCFCE7] border border-[#86EFAC]" /> Present
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-[#FEF3C7] border border-[#FDE68A]" /> Late
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-[#DBEAFE] border border-[#93C5FD]" /> Leave
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded bg-[#FEE2E2] border border-[#FECACA]" /> Absent
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-[#64748B] mb-1.5">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d} className="py-1">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: calendarDays.leadingEmpty }).map((_, i) => (
            <div key={`empty-${i}`} className="h-14 sm:h-16 rounded-lg bg-[#F8FAFC]/50" />
          ))}
          {calendarDays.days.map((d) => {
            const styleMap: Record<string, string> = {
              present: 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]',
              late: 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]',
              leave: 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]',
              absent: 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]',
              sunday: 'bg-[#F8FAFC] border-[#E5E7EB] text-[#94A3B8]',
              upcoming: 'bg-white border-[#E5E7EB] text-[#94A3B8]',
            };
            return (
              <button
                key={d.dateStr}
                type="button"
                onClick={() => openCorrection(d.dateStr, d.rec)}
                title="Click to correct or log attendance"
                className={`h-14 sm:h-16 rounded-lg border p-1.5 flex flex-col justify-between text-left transition-all hover:ring-2 hover:ring-[#2563EB]/30 ${
                  styleMap[d.status]
                }`}
              >
                <span className="text-[11px] font-semibold tabular-nums">{d.day}</span>
                <span className="text-[9px] font-medium truncate">
                  {d.rec
                    ? formatISTTime(d.rec.check_in_at).replace(' ', '')
                    : d.status === 'leave'
                    ? 'Leave'
                    : d.status === 'absent'
                    ? 'Absent'
                    : d.status === 'sunday'
                    ? 'Off'
                    : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Daily Records */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] bg-[#F8FAFC]">
          <h2 className="text-sm font-semibold text-[#111827]">Daily Check-In &amp; Check-Out Records</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Check In</th>
                <th className="px-4 py-2.5">Check Out</th>
                <th className="px-4 py-2.5 text-right">Break</th>
                <th className="px-4 py-2.5 text-right">Hours</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Correction Note</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {monthRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    No attendance records for {selectedMonth}. Click any calendar day to add one.
                  </td>
                </tr>
              ) : (
                monthRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-medium text-[#111827] whitespace-nowrap">
                      {formatDisplayDate(rec.work_date)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">{formatISTTime(rec.check_in_at)}</td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      {rec.check_out_at ? formatISTTime(rec.check_out_at) : 'Active'}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{rec.break_minutes}m</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">
                      {rec.check_out_at ? formatMinutesToHours(rec.total_working_minutes) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {rec.is_late ? (
                        <StatusBadge status="LATE" label={`Late ${rec.late_minutes}m`} />
                      ) : (
                        <StatusBadge status="ON_TIME" />
                      )}
                    </td>
                    <td className="px-4 py-3 text-[11px] text-[#64748B] max-w-[180px] truncate">
                      {rec.notes || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => openCorrection(rec.work_date, rec)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[11px] font-medium text-[#111827]"
                      >
                        <Edit2 className="w-3 h-3" /> Correct
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attendance Correction Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/30 backdrop-blur-[1px] p-4">
          <form
            onSubmit={handleSaveCorrection}
            className="bg-white rounded-xl border border-[#E5E7EB] shadow-xl max-w-md w-full p-5 space-y-4 animate-page-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111827]">
                Fix Attendance ({formatDisplayDate(workDate)})
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#64748B]" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Arrived At (IST) *</label>
                <input
                  type="time"
                  required
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Left At (IST)</label>
                <input
                  type="time"
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Break (mins)</label>
                <input
                  type="number"
                  min={0}
                  max={480}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(Number(e.target.value))}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">
                Why are you changing this? (Required) *
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Staff forgot to check in on time; confirmed present at 9:00 AM."
                className="w-full text-xs border border-[#E5E7EB] rounded-lg p-3 focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#111827] border border-[#E5E7EB] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save & Audit Log'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
