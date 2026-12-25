import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LogIn,
  LogOut,
  ArrowRight,
  Clock,
  CheckCircle2,
  Trophy,
  Layers,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import {
  formatDisplayDate,
  formatISTTime,
  formatMinutesToHours,
  getISTDateString,
  getMonthKey,
} from '../utils/date';

export function EmployeeDashboard() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [breakMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'checkin' | 'checkout' | null>(null);
  const [teamRank, setTeamRank] = useState<{ rank: number; total: number } | null>(null);

  const today = getISTDateString();
  const currentMonth = getMonthKey(today);
  const [selectedMonth, setSelectedMonth] = useState(() => currentMonth);

  const monthOptions = useMemo(() => {
    const keys = new Set<string>([currentMonth]);
    const [cy, cm] = currentMonth.split('-').map(Number);
    for (let i = 1; i < 6; i++) {
      const dt = new Date(Date.UTC(cy, cm - 1 - i, 1));
      keys.add(dt.toISOString().slice(0, 7));
    }
    for (const p of dataset.productionEntries) {
      keys.add(getMonthKey(p.work_date));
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
  }, [currentMonth, dataset.productionEntries]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!session?.employee) return;
      try {
        const data = await dataService.fetchTeamLeaderboardData();
        const totals = new Map<string, number>();
        for (const m of data.roster) totals.set(m.id, 0);
        for (const e of data.approvedEntries) {
          if (getMonthKey(e.work_date) === currentMonth) {
            totals.set(e.employee_id, (totals.get(e.employee_id) ?? 0) + Number(e.tons_completed));
          }
        }
        const sorted = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
        const idx = sorted.findIndex(([id]) => id === session.employee!.id);
        if (active && idx !== -1) {
          setTeamRank({ rank: idx + 1, total: sorted.length });
        }
      } catch {
        // silent fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [session, currentMonth, dataset.productionEntries]);

  const todayAttendance = useMemo(
    () => dataset.attendance.find((a) => a.work_date === today) ?? null,
    [dataset.attendance, today]
  );

  const todayApprovedTons = useMemo(
    () =>
      dataset.productionEntries
        .filter((p) => p.work_date === today && p.status === 'APPROVED')
        .reduce((acc, p) => acc + Number(p.tons_completed), 0),
    [dataset.productionEntries, today]
  );

  const pendingTons = useMemo(
    () =>
      dataset.productionEntries
        .filter((p) => p.status === 'PENDING')
        .reduce((acc, p) => acc + Number(p.tons_completed), 0),
    [dataset.productionEntries]
  );

  const rejectedCount = useMemo(
    () => dataset.productionEntries.filter((p) => p.status === 'REJECTED').length,
    [dataset.productionEntries]
  );

  const monthlyTotals = useMemo(() => {
    let approved = 0;
    let pending = 0;
    for (const p of dataset.productionEntries) {
      if (selectedMonth !== 'ALL' && getMonthKey(p.work_date) !== selectedMonth) continue;
      const t = Number(p.tons_completed) || 0;
      if (p.status === 'APPROVED') approved += t;
      else if (p.status === 'PENDING') pending += t;
    }
    return {
      approved: Number(approved.toFixed(2)),
      pending: Number(pending.toFixed(2)),
    };
  }, [dataset.productionEntries, selectedMonth]);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );

  const todayWorkingDisplay = useMemo(() => {
    if (!todayAttendance) return '0h 00m';
    if (todayAttendance.check_out_at) {
      return formatMinutesToHours(todayAttendance.total_working_minutes);
    }
    const elapsed = Math.max(
      0,
      Math.floor((Date.now() - new Date(todayAttendance.check_in_at).getTime()) / 60000) -
        todayAttendance.break_minutes
    );
    return formatMinutesToHours(elapsed);
  }, [todayAttendance]);

  const executeAttendanceAction = async () => {
    if (!session || !confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === 'checkin') {
        await dataService.checkIn(session);
        showToast('Checked in successfully.', 'success');
        await refreshData();
        setConfirmAction(null);
      } else if (confirmAction === 'checkout' && todayAttendance) {
        await dataService.checkOut(session, todayAttendance.id, breakMinutes);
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
    <div className="space-y-6">
      {/* 1. Welcome & Today's Workday Card (Pixel Sky & Ocean Artwork) */}
      <div
        className="relative overflow-hidden bg-[#8BD6E9] text-[#0F172A] rounded-2xl border border-[#72C2D8] p-5 sm:p-6 min-h-[148px] sm:min-h-[164px] flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-xs"
        style={{
          backgroundImage: "url('/hero-sky-banner.png'), url('/hero-sky-ocean.png')",
          backgroundPosition: 'right bottom, right bottom',
          backgroundSize: 'auto 100%, auto 32.6923%',
          backgroundRepeat: 'no-repeat, repeat-x',
          imageRendering: 'pixelated',
        }}
      >
        {/* Subtle left sky scrim to keep greeting text crisp on narrow screens */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-full sm:w-2/3 bg-gradient-to-r from-[#8BD6E9]/80 via-[#8BD6E9]/25 to-transparent"
        />

        <div className="relative z-10 space-y-1.5">
          <p className="text-xs text-[#0F172A]/75 font-medium">
            {formatDisplayDate(today)} • {session?.employee?.employee_code}
          </p>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-[-0.02em]">
            Hello, {session?.profile.full_name.split(' ')[0]}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs pt-0.5">
            {!todayAttendance && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 backdrop-blur-xs text-[#334155] font-medium ring-1 ring-white/90">
                <span className="w-2 h-2 rounded-full bg-[#64748B]" />
                You haven&apos;t checked in yet today.
              </span>
            )}
            {todayAttendance && !todayAttendance.check_out_at && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/85 backdrop-blur-xs text-[#0F172A] font-medium ring-1 ring-white">
                <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
                Working now • Started at {formatISTTime(todayAttendance.check_in_at)} (
                {todayWorkingDisplay})
              </span>
            )}
            {todayAttendance && todayAttendance.check_out_at && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/85 backdrop-blur-xs text-[#0F172A] font-medium ring-1 ring-white">
                <span className="w-2 h-2 rounded-full bg-[#0F172A]" />
                Done for today • Worked {todayWorkingDisplay}
              </span>
            )}
          </div>
        </div>

        {/* Primary Attendance Button */}
        <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {!todayAttendance && (
            <button
              onClick={() => setConfirmAction('checkin')}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium shadow-md transition-colors disabled:opacity-50"
            >
              <LogIn className="w-4 h-4" />
              Check In
            </button>
          )}

          {todayAttendance && !todayAttendance.check_out_at && (
            <button
              onClick={() => setConfirmAction('checkout')}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-medium shadow-md transition-colors disabled:opacity-50"
            >
              <LogOut className="w-4 h-4" />
              Check Out
            </button>
          )}
        </div>
      </div>

      {/* Alert if any rejected entry needs fixing */}
      {rejectedCount > 0 && (
        <Link
          to="/production"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#DC2626] hover:bg-[#FEE2E2]/70 transition-colors"
        >
          <span>
            <strong>{rejectedCount} entry needs fixing.</strong> Tap here to edit and send it back
            for approval.
          </span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </Link>
      )}

      {/* 2. Three Simple, Easy-to-Read Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card A: Finished This Month (with Month Filter) */}
        <div className="bg-white border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#16A34A]" /> Rebar Finished
            </span>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="text-xs font-medium bg-[#F8FAFC] border border-[#EAECEF] rounded-lg px-2.5 py-1 text-[#111827] focus:outline-none focus:border-[#2563EB]"
              aria-label="Filter by month"
            >
              <option value="ALL">All months</option>
              {monthOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-3xl font-semibold text-[#111827] tabular-nums">
              {monthlyTotals.approved.toFixed(2)}{' '}
              <span className="text-sm font-medium text-[#16A34A]">Tons</span>
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              Approved output •{' '}
              <span className="text-[#D97706] font-medium">
                {monthlyTotals.pending.toFixed(2)} Tons waiting approval
              </span>
            </p>
          </div>
        </div>

        {/* Card B: Today's Work */}
        <div className="bg-white border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between gap-4">
          <span className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-[#2563EB]" /> Today&apos;s Summary
          </span>

          <div>
            <div className="text-3xl font-semibold text-[#111827] tabular-nums">
              {todayApprovedTons.toFixed(2)}{' '}
              <span className="text-sm font-medium text-[#64748B]">Tons</span>
            </div>
            <p className="text-xs text-[#64748B] mt-1">
              Hours today: <strong className="text-[#111827]">{todayWorkingDisplay}</strong> •{' '}
              {pendingTons.toFixed(1)} Tons pending
            </p>
          </div>
        </div>

        {/* Card C: Team Rank */}
        <Link
          to="/team-productivity"
          className="bg-white border border-[#EAECEF] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#2563EB]/40 transition-colors group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-[#D97706]" /> Team Rank (This Month)
            </span>
            <ArrowRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#2563EB] transition-colors" />
          </div>

          <div>
            <div className="text-3xl font-semibold text-[#111827] tabular-nums">
              {teamRank ? `#${teamRank.rank}` : '—'}
              {teamRank && (
                <span className="text-sm font-normal text-[#64748B] ml-1.5">
                  out of {teamRank.total} people
                </span>
              )}
            </div>
            <p className="text-xs text-[#2563EB] mt-1 font-medium">See team leaderboard</p>
          </div>
        </Link>
      </div>

      {/* 3. Simple Recent Work List */}
      <div className="bg-white border border-[#EAECEF] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EAECEF] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#64748B]" /> My Recent Entries
          </h2>
          <Link to="/production" className="text-xs font-medium text-[#2563EB] hover:underline">
            See all &rarr;
          </Link>
        </div>

        <div className="divide-y divide-[#EAECEF]">
          {dataset.productionEntries.slice(0, 5).map((entry) => {
            const proj = projectMap.get(entry.project_id);
            return (
              <Link
                key={entry.id}
                to="/production"
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#111827] truncate">
                    {proj ? `${proj.project_code} — ${proj.name}` : entry.project_id}
                  </div>
                  <div className="text-[11px] text-[#64748B] mt-0.5">
                    {formatDisplayDate(entry.work_date)} • {entry.category}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-bold text-[#111827] tabular-nums">
                    {Number(entry.tons_completed).toFixed(2)} MT
                  </span>
                  <StatusBadge status={entry.status} />
                </div>
              </Link>
            );
          })}
          {dataset.productionEntries.length === 0 && (
            <div className="px-5 py-10 text-center text-xs text-[#64748B]">
              You haven&apos;t added any rebar tons yet. Tap &ldquo;Add Today&apos;s Tons&rdquo;
              above to start.
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction === 'checkin' ? 'Start Your Workday?' : 'Finish Workday?'}
        description={
          confirmAction === 'checkin'
            ? `Check in now for ${formatDisplayDate(today)}?`
            : `Check out for ${formatDisplayDate(today)} and go to submit your daily rebar tons?`
        }
        confirmLabel={confirmAction === 'checkin' ? 'Yes, Check In' : 'Check Out & Submit Tons'}
        loading={busy}
        onConfirm={executeAttendanceAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
