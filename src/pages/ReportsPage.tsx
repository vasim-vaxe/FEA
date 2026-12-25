import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import {
  formatDisplayDate,
  formatISTTime,
  formatMinutesToHours,
  getISTDateString,
  getMonthKey,
} from '../utils/date';
import { calculateProductivity } from '../utils/productivity';

type ReportType =
  | 'daily_attendance'
  | 'monthly_attendance'
  | 'employee_production'
  | 'project_production'
  | 'daily_tons'
  | 'monthly_tons'
  | 'productivity_per_hour'
  | 'pending_approvals';

const REPORT_OPTIONS: { id: ReportType; label: string; description: string }[] = [
  { id: 'productivity_per_hour', label: 'Productivity Per Hour', description: 'Approved MT / unique daily working hours.' },
  { id: 'daily_attendance', label: 'Daily Attendance', description: 'Check-in/out, breaks, and punctuality.' },
  { id: 'monthly_attendance', label: 'Monthly Attendance', description: 'Employee-wise working days and hours.' },
  { id: 'employee_production', label: 'Employee Production', description: 'Approved, Pending & Rejected MT per employee.' },
  { id: 'project_production', label: 'Project Production', description: 'Approved vs Pending MT per project.' },
  { id: 'daily_tons', label: 'Daily Tons', description: 'Date-by-date approved vs submitted metric tons.' },
  { id: 'monthly_tons', label: 'Monthly Tons', description: 'Month-by-month approved vs submitted metric tons.' },
  { id: 'pending_approvals', label: 'Pending Approvals', description: 'Submissions currently awaiting review.' },
];

export function ReportsPage() {
  const { dataset } = useApp();
  const { showToast } = useToast();
  const today = getISTDateString();

  const [reportType, setReportType] = useState<ReportType>('productivity_per_hour');
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedMonth, setSelectedMonth] = useState(() => getMonthKey(today));

  const empMap = useMemo(() => new Map(dataset.employees.map((e) => [e.id, e])), [dataset.employees]);
  const projMap = useMemo(() => new Map(dataset.projects.map((p) => [p.id, p])), [dataset.projects]);

  const { columns, rows, title } = useMemo((): {
    columns: string[];
    rows: (string | number)[][];
    title: string;
  } => {
    switch (reportType) {
      case 'daily_attendance': {
        const recs = dataset.attendance.filter((a) => a.work_date === selectedDate);
        return {
          title: `Daily Attendance (${formatDisplayDate(selectedDate)})`,
          columns: ['Emp ID', 'Employee', 'Check In', 'Check Out', 'Break (m)', 'Hours', 'Status'],
          rows: recs.map((a) => {
            const emp = empMap.get(a.employee_id);
            return [
              emp?.employee_code ?? '—',
              emp?.full_name ?? '—',
              formatISTTime(a.check_in_at),
              a.check_out_at ? formatISTTime(a.check_out_at) : 'Active',
              a.break_minutes,
              a.check_out_at ? formatMinutesToHours(a.total_working_minutes) : '—',
              a.is_late ? `Late (${a.late_minutes}m)` : 'On Time',
            ];
          }),
        };
      }
      case 'monthly_attendance': {
        return {
          title: `Monthly Attendance (${selectedMonth})`,
          columns: ['Emp ID', 'Employee', 'Days Present', 'Total Hours', 'Late Days', 'Early Out Days'],
          rows: dataset.employees.map((emp) => {
            const recs = dataset.attendance.filter(
              (a) => a.employee_id === emp.id && getMonthKey(a.work_date) === selectedMonth
            );
            const mins = recs.reduce((s, r) => s + (r.total_working_minutes || 0), 0);
            return [
              emp.employee_code,
              emp.full_name,
              recs.length,
              Number((mins / 60).toFixed(2)),
              recs.filter((r) => r.is_late).length,
              recs.filter((r) => r.is_early_departure).length,
            ];
          }),
        };
      }
      case 'employee_production': {
        return {
          title: `Employee Production (${selectedMonth})`,
          columns: ['Emp ID', 'Employee', 'Approved (MT)', 'Pending (MT)', 'Rejected (MT)', 'Submitted (MT)'],
          rows: dataset.employees.map((emp) => {
            const entries = dataset.productionEntries.filter(
              (p) => p.employee_id === emp.id && getMonthKey(p.work_date) === selectedMonth
            );
            const m = calculateProductivity(entries, []);
            return [emp.employee_code, emp.full_name, m.approvedTons, m.pendingTons, m.rejectedTons, m.submittedTons];
          }),
        };
      }
      case 'project_production': {
        return {
          title: 'Project Production',
          columns: ['Code', 'Project', 'Client', 'Estimated (MT)', 'Approved (MT)', 'Pending (MT)', 'Status'],
          rows: dataset.projects.map((proj) => {
            const entries = dataset.productionEntries.filter((p) => p.project_id === proj.id);
            const m = calculateProductivity(entries, []);
            return [
              proj.project_code,
              proj.name,
              proj.client_name,
              proj.estimated_tons,
              m.approvedTons,
              m.pendingTons,
              proj.status.toUpperCase(),
            ];
          }),
        };
      }
      case 'daily_tons': {
        const byDate = new Map<string, { approved: number; pending: number; rejected: number }>();
        for (const p of dataset.productionEntries) {
          if (getMonthKey(p.work_date) !== selectedMonth) continue;
          const cur = byDate.get(p.work_date) ?? { approved: 0, pending: 0, rejected: 0 };
          if (p.status === 'APPROVED') cur.approved += Number(p.tons_completed);
          if (p.status === 'PENDING') cur.pending += Number(p.tons_completed);
          if (p.status === 'REJECTED') cur.rejected += Number(p.tons_completed);
          byDate.set(p.work_date, cur);
        }
        return {
          title: `Daily Tons (${selectedMonth})`,
          columns: ['Date', 'Approved (MT)', 'Pending (MT)', 'Rejected (MT)'],
          rows: Array.from(byDate.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([dt, v]) => [
              formatDisplayDate(dt),
              Number(v.approved.toFixed(3)),
              Number(v.pending.toFixed(3)),
              Number(v.rejected.toFixed(3)),
            ]),
        };
      }
      case 'monthly_tons': {
        const byMonth = new Map<string, { approved: number; pending: number; rejected: number }>();
        for (const p of dataset.productionEntries) {
          const mk = getMonthKey(p.work_date);
          const cur = byMonth.get(mk) ?? { approved: 0, pending: 0, rejected: 0 };
          if (p.status === 'APPROVED') cur.approved += Number(p.tons_completed);
          if (p.status === 'PENDING') cur.pending += Number(p.tons_completed);
          if (p.status === 'REJECTED') cur.rejected += Number(p.tons_completed);
          byMonth.set(mk, cur);
        }
        return {
          title: 'Monthly Tons',
          columns: ['Month', 'Approved (MT)', 'Pending (MT)', 'Rejected (MT)'],
          rows: Array.from(byMonth.entries())
            .sort((a, b) => b[0].localeCompare(a[0]))
            .map(([mk, v]) => [
              mk,
              Number(v.approved.toFixed(3)),
              Number(v.pending.toFixed(3)),
              Number(v.rejected.toFixed(3)),
            ]),
        };
      }
      case 'productivity_per_hour': {
        return {
          title: `Productivity Per Hour (${selectedMonth})`,
          columns: ['Emp ID', 'Employee', 'Approved (MT)', 'Actual Hours', 'Rate (MT/hr)'],
          rows: dataset.employees.map((emp) => {
            const entries = dataset.productionEntries.filter(
              (p) => p.employee_id === emp.id && getMonthKey(p.work_date) === selectedMonth
            );
            const att = dataset.attendance.filter(
              (a) => a.employee_id === emp.id && getMonthKey(a.work_date) === selectedMonth
            );
            const m = calculateProductivity(entries, att);
            return [emp.employee_code, emp.full_name, m.approvedTons, m.actualWorkingHours, m.tonsPerHour];
          }),
        };
      }
      case 'pending_approvals': {
        const pending = dataset.productionEntries.filter((p) => p.status === 'PENDING');
        return {
          title: 'Pending Approvals',
          columns: ['Work Date', 'Employee', 'Project', 'Category', 'Submitted (MT)', 'Description'],
          rows: pending.map((p) => [
            formatDisplayDate(p.work_date),
            empMap.get(p.employee_id)?.full_name ?? '—',
            projMap.get(p.project_id)?.project_code ?? '—',
            p.category,
            Number(p.tons_completed),
            p.description,
          ]),
        };
      }
    }
  }, [reportType, dataset, selectedDate, selectedMonth, empMap, projMap]);

  const exportExcel = () => {
    const ws = XLSX.utils.aoa_to_sheet([columns, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Report');
    XLSX.writeFile(wb, `${reportType}_${today}.xlsx`);
    showToast('Excel report exported.', 'success');
  };

  const exportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.setFontSize(13);
    doc.text('RebarFlow — ' + title, 14, 16);
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Generated ${formatDisplayDate(today)} (IST)`, 14, 22);
    autoTable(doc, {
      head: [columns],
      body: rows.map((r) => r.map(String)),
      startY: 28,
      styles: { fontSize: 8 },
      headStyles: { fillColor: [17, 24, 39] },
    });
    doc.save(`${reportType}_${today}.pdf`);
    showToast('PDF report exported.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">Download Reports</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Pick a report below and download it as Excel or PDF.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#111827] text-xs font-medium"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" /> Excel
          </button>
          <button
            onClick={exportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#E5E7EB] p-4 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-[#111827] mb-1">Report type</label>
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value as ReportType)}
            className="w-full text-xs bg-white border border-[#E5E7EB] rounded-md px-2.5 py-2"
          >
            {REPORT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label} — {opt.description}
              </option>
            ))}
          </select>
        </div>

        {reportType === 'daily_attendance' ? (
          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1">Date</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full text-xs border border-[#E5E7EB] rounded-md px-2.5 py-2"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1">Month</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full text-xs border border-[#E5E7EB] rounded-md px-2.5 py-2"
            />
          </div>
        )}
      </div>

      <div className="bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
          <span className="text-xs font-semibold text-[#111827]">{title}</span>
          <span className="text-[11px] text-[#64748B]">{rows.length} row(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              <tr>
                {columns.map((c) => (
                  <th key={c} className="px-4 py-2.5 whitespace-nowrap">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    No records match this criteria.
                  </td>
                </tr>
              ) : (
                rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-[#F8FAFC]">
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-3 text-[#111827] tabular-nums">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
