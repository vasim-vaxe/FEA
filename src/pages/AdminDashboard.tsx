import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Users,
  CheckCircle2,
  Clock,
  FolderKanban,
  FileBarChart2,
  UserPlus,
  Calendar,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { Skeleton } from '../components/ui/StatCard';
import { formatDisplayDate, getISTDateString, getMonthKey } from '../utils/date';
import { calculateProductivity } from '../utils/productivity';

export function AdminDashboard() {
  const { session, dataset, loadingData } = useApp();
  const today = getISTDateString();
  const currentMonth = getMonthKey(today);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const [y, m] = today.split('-');
    return `${y}-${m}-01`;
  });
  const [dateTo, setDateTo] = useState<string>(today);
  const [bottomTab, setBottomTab] = useState<'projects' | 'staff'>('projects');

  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.status === 'active'),
    [dataset.employees]
  );

  const activeProjectsCount = useMemo(
    () => dataset.projects.filter((p) => p.status === 'active').length,
    [dataset.projects]
  );

  const presentTodayIds = useMemo(
    () => new Set(dataset.attendance.filter((a) => a.work_date === today).map((a) => a.employee_id)),
    [dataset.attendance, today]
  );

  const onLeaveTodayCount = useMemo(
    () =>
      new Set(
        dataset.leaveRequests
          .filter((l) => l.status === 'APPROVED' && l.start_date <= today && l.end_date >= today)
          .map((l) => l.employee_id)
      ).size,
    [dataset.leaveRequests, today]
  );

  const presentTodayCount = presentTodayIds.size;
  const absentTodayCount = Math.max(0, activeEmployees.length - presentTodayCount - onLeaveTodayCount);

  const filteredEntries = useMemo(() => {
    return dataset.productionEntries.filter((p) => {
      if (selectedProjectId !== 'ALL' && p.project_id !== selectedProjectId) return false;
      if (dateFrom && p.work_date < dateFrom) return false;
      if (dateTo && p.work_date > dateTo) return false;
      return true;
    });
  }, [dataset.productionEntries, selectedProjectId, dateFrom, dateTo]);

  const filteredAttendance = useMemo(() => {
    return dataset.attendance.filter((a) => {
      if (dateFrom && a.work_date < dateFrom) return false;
      if (dateTo && a.work_date > dateTo) return false;
      return true;
    });
  }, [dataset.attendance, dateFrom, dateTo]);

  const totalApprovedTons = useMemo(
    () =>
      filteredEntries
        .filter((p) => p.status === 'APPROVED')
        .reduce((acc, p) => acc + Number(p.tons_completed), 0),
    [filteredEntries]
  );

  const monthlyApprovedTons = useMemo(
    () =>
      dataset.productionEntries
        .filter(
          (p) =>
            getMonthKey(p.work_date) === currentMonth &&
            p.status === 'APPROVED' &&
            (selectedProjectId === 'ALL' || p.project_id === selectedProjectId)
        )
        .reduce((acc, p) => acc + Number(p.tons_completed), 0),
    [dataset.productionEntries, currentMonth, selectedProjectId]
  );

  const pendingApprovals = useMemo(
    () => dataset.productionEntries.filter((p) => p.status === 'PENDING'),
    [dataset.productionEntries]
  );

  const pendingTons = useMemo(
    () => pendingApprovals.reduce((s, p) => s + Number(p.tons_completed), 0),
    [pendingApprovals]
  );

  const pendingLeavesCount = useMemo(
    () => dataset.leaveRequests.filter((l) => l.status === 'PENDING').length,
    [dataset.leaveRequests]
  );

  const dailyBarData = useMemo(() => {
    const map = new Map<string, { date: string; approved: number }>();
    for (const p of filteredEntries) {
      if (p.status !== 'APPROVED') continue;
      const cur = map.get(p.work_date) ?? { date: p.work_date, approved: 0 };
      cur.approved += Number(p.tons_completed);
      map.set(p.work_date, cur);
    }
    const list = Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        label: formatDisplayDate(d.date).slice(0, 6),
        approved: Number(d.approved.toFixed(2)),
      }));
    const peak = Math.max(0, ...list.map((x) => x.approved));
    return list.map((x) => ({ ...x, isPeak: x.approved > 0 && x.approved === peak }));
  }, [filteredEntries]);

  const projectRows = useMemo(() => {
    return dataset.projects.map((p) => {
      const approved = filteredEntries
        .filter((e) => e.project_id === p.id && e.status === 'APPROVED')
        .reduce((s, e) => s + Number(e.tons_completed), 0);
      const pct = p.estimated_tons > 0 ? Math.min(100, (approved / p.estimated_tons) * 100) : 0;
      return {
        id: p.id,
        code: p.project_code,
        name: p.name,
        approved: Number(approved.toFixed(2)),
        pct: Number(pct.toFixed(1)),
      };
    });
  }, [dataset.projects, filteredEntries]);

  const staffRows = useMemo(() => {
    const rows = activeEmployees.map((emp) => {
      const empEntries = filteredEntries.filter((p) => p.employee_id === emp.id);
      const empAtt = filteredAttendance.filter((a) => a.employee_id === emp.id);
      const m = calculateProductivity(empEntries, empAtt);
      return {
        id: emp.id,
        code: emp.employee_code,
        name: emp.full_name,
        approved: m.approvedTons,
        mtPerHr: m.tonsPerHour,
      };
    });
    const maxApproved = Math.max(1, ...rows.map((r) => r.approved));
    return rows
      .sort((a, b) => b.approved - a.approved)
      .map((r) => ({
        ...r,
        pct: Math.round((r.approved / maxApproved) * 100),
      }));
  }, [activeEmployees, filteredEntries, filteredAttendance]);

  if (loadingData) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Simple Welcome & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-[#64748B]">{formatDisplayDate(today)}</p>
          <h1 className="text-2xl font-semibold text-[#111827] tracking-[-0.02em]">
            Hello, {session?.profile.full_name.split(' ')[0]}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 bg-white border border-[#EAECEF] rounded-lg px-2.5 py-1.5 text-xs text-[#111827]">
            <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="text-xs bg-transparent focus:outline-none"
              aria-label="From date"
            />
            <span className="text-[#94A3B8]">–</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="text-xs bg-transparent focus:outline-none"
              aria-label="To date"
            />
          </div>

          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="text-xs bg-white border border-[#EAECEF] rounded-lg px-3 py-2 text-[#111827] focus:outline-none focus:border-[#2563EB]"
            aria-label="Filter by project"
          >
            <option value="ALL">All projects</option>
            {dataset.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.project_code} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Action Alert Banner (only shown if items need review) */}
      {(pendingApprovals.length > 0 || pendingLeavesCount > 0) && (
        <div className="flex flex-col sm:flex-row gap-3">
          {pendingApprovals.length > 0 && (
            <Link
              to="/approvals"
              className="flex-1 flex items-center justify-between gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#B45309] hover:bg-[#FEF3C7]/70 transition-colors"
            >
              <span>
                <strong>{pendingApprovals.length} rebar submission(s)</strong> ({pendingTons.toFixed(1)}{' '}
                Tons) waiting for your approval
              </span>
              <span className="inline-flex items-center gap-1 font-semibold shrink-0">
                Review <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </Link>
          )}
          {pendingLeavesCount > 0 && (
            <Link
              to="/settings"
              className="flex items-center justify-between gap-3 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-xs text-[#1D4ED8] hover:bg-[#DBEAFE]/70 transition-colors"
            >
              <span>
                <strong>{pendingLeavesCount} leave request(s)</strong> pending
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Link>
          )}
        </div>
      )}

      {/* 2. Four Easy-to-Read Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#EAECEF] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Staff Present Today</span>
            <Users className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="mt-2.5 text-3xl font-semibold text-[#111827] tabular-nums">
            {presentTodayCount}{' '}
            <span className="text-sm font-normal text-[#64748B]">of {activeEmployees.length}</span>
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            {onLeaveTodayCount} on leave • {absentTodayCount} absent
          </p>
        </div>

        <div className="bg-white border border-[#EAECEF] rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Rebar Approved</span>
            <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
          </div>
          <div className="mt-2.5 text-3xl font-semibold text-[#111827] tabular-nums">
            {totalApprovedTons.toFixed(1)}{' '}
            <span className="text-sm font-medium text-[#16A34A]">Tons</span>
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            {monthlyApprovedTons.toFixed(1)} Tons this month
          </p>
        </div>

        <Link
          to="/approvals"
          className="bg-white border border-[#EAECEF] rounded-2xl p-5 hover:border-[#2563EB]/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Waiting Approval</span>
            <Clock className="w-4 h-4 text-[#D97706]" />
          </div>
          <div className="mt-2.5 text-3xl font-semibold text-[#111827] tabular-nums">
            {pendingApprovals.length}{' '}
            <span className="text-sm font-normal text-[#64748B]">entries</span>
          </div>
          <p className="mt-1 text-xs text-[#D97706] font-medium">
            {pendingTons.toFixed(1)} Tons to review
          </p>
        </Link>

        <Link
          to="/projects"
          className="bg-white border border-[#EAECEF] rounded-2xl p-5 hover:border-[#2563EB]/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B]">
            <span>Active Projects</span>
            <FolderKanban className="w-4 h-4 text-[#2563EB]" />
          </div>
          <div className="mt-2.5 text-3xl font-semibold text-[#111827] tabular-nums">
            {activeProjectsCount}{' '}
            <span className="text-sm font-normal text-[#64748B]">running</span>
          </div>
          <p className="mt-1 text-xs text-[#64748B]">
            {dataset.projects.length} total projects
          </p>
        </Link>
      </div>

      {/* 3. Daily Output Chart + Simple Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-[#EAECEF] rounded-2xl p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-[#111827]">Daily Approved Rebar (Tons)</h2>
            <p className="text-xs text-[#64748B]">Verified tons completed each day</p>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyBarData} barCategoryGap="20%">
                <defs>
                  <linearGradient id="softBlueBarAdmin" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#DBEAFE" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#93C5FD" stopOpacity={0.85} />
                  </linearGradient>
                  <linearGradient id="peakBlueBarAdmin" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3B82F6" stopOpacity={1} />
                    <stop offset="100%" stopColor="#1D4ED8" stopOpacity={1} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                />
                <YAxis hide />
                <Tooltip
                  cursor={{ fill: 'rgba(239, 246, 255, 0.45)' }}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #EAECEF',
                    borderRadius: '10px',
                    fontSize: '12px',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                  }}
                />
                <Bar dataKey="approved" name="Approved (MT)" radius={[10, 10, 8, 8]}>
                  {dailyBarData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.isPeak ? 'url(#peakBlueBarAdmin)' : 'url(#softBlueBarAdmin)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Plain-English Quick Actions */}
        <div className="lg:col-span-5 bg-white border border-[#EAECEF] rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#EAECEF]">
            <h2 className="text-sm font-semibold text-[#111827]">Quick Actions</h2>
            <p className="text-xs text-[#64748B]">Common daily tasks</p>
          </div>

          <div className="divide-y divide-[#EAECEF] flex-1">
            <Link
              to="/approvals"
              className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F0FDF4] text-[#16A34A] flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#111827]">Approve Rebar Tons</div>
                  <div className="text-[11px] text-[#64748B]">
                    {pendingApprovals.length} waiting for review
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#94A3B8]" />
            </Link>

            <Link
              to="/attendance"
              className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#111827]">Check Staff Attendance</div>
                  <div className="text-[11px] text-[#64748B]">
                    See who checked in &amp; monthly calendars
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#94A3B8]" />
            </Link>

            <Link
              to="/project-assignments"
              className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#F4F6F8] text-[#111827] flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#111827]">Assign Staff to Projects</div>
                  <div className="text-[11px] text-[#64748B]">
                    Manage who works on which project
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#94A3B8]" />
            </Link>

            <Link
              to="/reports"
              className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#FFFBEB] text-[#D97706] flex items-center justify-center">
                  <FileBarChart2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#111827]">Download Reports</div>
                  <div className="text-[11px] text-[#64748B]">
                    Export Excel &amp; PDF summaries
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#94A3B8]" />
            </Link>
          </div>
        </div>
      </div>

      {/* 4. Simple Project Progress & Staff Output */}
      <div className="bg-white border border-[#EAECEF] rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setBottomTab('projects')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                bottomTab === 'projects'
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#F4F6F8] text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Project Progress
            </button>
            <button
              onClick={() => setBottomTab('staff')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                bottomTab === 'staff'
                  ? 'bg-[#111827] text-white'
                  : 'bg-[#F4F6F8] text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Staff Output
            </button>
          </div>

          <Link
            to={bottomTab === 'projects' ? '/projects' : '/team-productivity'}
            className="text-xs font-medium text-[#2563EB] hover:underline"
          >
            See all &rarr;
          </Link>
        </div>

        <div className="space-y-2.5">
          {bottomTab === 'projects'
            ? projectRows.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4">
                  <div className="flex-1 bg-[#F4F6F8] rounded-lg h-9 relative overflow-hidden flex items-center px-3">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#DBEAFE]/80 rounded-lg transition-all"
                      style={{ width: `${Math.max(6, p.pct)}%` }}
                    />
                    <span className="relative z-10 text-xs font-medium text-[#111827] truncate">
                      {p.code} — {p.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 text-xs tabular-nums">
                    <span className="font-semibold text-[#111827]">{p.approved.toFixed(1)} MT</span>
                    <span className="text-[#64748B] w-11 text-right">{p.pct}%</span>
                  </div>
                </div>
              ))
            : staffRows.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-4">
                  <div className="flex-1 bg-[#F4F6F8] rounded-lg h-9 relative overflow-hidden flex items-center px-3">
                    <div
                      className="absolute inset-y-0 left-0 bg-[#DCFCE7] rounded-lg transition-all"
                      style={{ width: `${Math.max(6, m.pct)}%` }}
                    />
                    <span className="relative z-10 text-xs font-medium text-[#111827] truncate">
                      {m.name} ({m.code})
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 text-xs tabular-nums">
                    <span className="font-semibold text-[#111827]">{m.approved.toFixed(1)} MT</span>
                    <span className="text-[#16A34A] w-16 text-right">{m.mtPerHr.toFixed(2)} MT/hr</span>
                  </div>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
}
