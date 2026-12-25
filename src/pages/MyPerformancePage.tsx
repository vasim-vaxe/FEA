import React, { useMemo } from 'react';
import { Award, Flame, Zap, ShieldCheck, Sparkles, Lock, CheckCircle2, Gauge, Clock, Trophy, Target, TrendingUp, FolderKanban } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { formatDisplayDate, getISTDateString, getMonthKey } from '../utils/date';
import { calculateProductivity } from '../utils/productivity';

export function MyPerformancePage() {
  const { dataset } = useApp();
  const today = getISTDateString();
  const currentMonth = getMonthKey(today);

  const overallMetrics = useMemo(
    () => calculateProductivity(dataset.productionEntries, dataset.attendance),
    [dataset.productionEntries, dataset.attendance]
  );

  const monthMetrics = useMemo(() => {
    const entries = dataset.productionEntries.filter((p) => getMonthKey(p.work_date) === currentMonth);
    const att = dataset.attendance.filter((a) => getMonthKey(a.work_date) === currentMonth);
    return calculateProductivity(entries, att);
  }, [dataset.productionEntries, dataset.attendance, currentMonth]);

  const approvedCount = useMemo(
    () => dataset.productionEntries.filter((p) => p.status === 'APPROVED').length,
    [dataset.productionEntries]
  );

  const rejectedCount = useMemo(
    () => dataset.productionEntries.filter((p) => p.status === 'REJECTED').length,
    [dataset.productionEntries]
  );

  // Achievement Milestones derived from real user records
  const achievements = useMemo(
    () => [
      {
        id: 'first-mt',
        title: 'First Tonnage',
        desc: 'Get your first rebar entry approved',
        unlocked: overallMetrics.approvedTons >= 1,
        progress: Math.min(100, Math.round((overallMetrics.approvedTons / 1) * 100)),
        icon: Sparkles,
      },
      {
        id: 'ten-club',
        title: '10 MT Club',
        desc: 'Reach 10 MT total approved output',
        unlocked: overallMetrics.approvedTons >= 10,
        progress: Math.min(100, Math.round((overallMetrics.approvedTons / 10) * 100)),
        icon: Flame,
      },
      {
        id: 'fifty-club',
        title: '50 MT Powerhouse',
        desc: 'Reach 50 MT total approved output',
        unlocked: overallMetrics.approvedTons >= 50,
        progress: Math.min(100, Math.round((overallMetrics.approvedTons / 50) * 100)),
        icon: Award,
      },
      {
        id: 'speed-pace',
        title: 'High Velocity',
        desc: 'Maintain ≥ 1.50 MT/hour pace',
        unlocked: overallMetrics.tonsPerHour >= 1.5,
        progress: Math.min(100, Math.round((overallMetrics.tonsPerHour / 1.5) * 100)),
        icon: Zap,
      },
      {
        id: 'clean-qa',
        title: 'Clean QA Record',
        desc: 'Zero rejected entries with approved work',
        unlocked: approvedCount > 0 && rejectedCount === 0,
        progress: approvedCount > 0 && rejectedCount === 0 ? 100 : approvedCount > 0 ? 50 : 0,
        icon: ShieldCheck,
      },
    ],
    [overallMetrics, approvedCount, rejectedCount]
  );

  const dailySeries = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of dataset.productionEntries) {
      if (p.status !== 'APPROVED') continue;
      map.set(p.work_date, (map.get(p.work_date) ?? 0) + Number(p.tons_completed));
    }
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dt, tons]) => ({
        date: formatDisplayDate(dt).slice(0, 6),
        approved: Number(tons.toFixed(2)),
      }));
  }, [dataset.productionEntries]);

  const projectBreakdown = useMemo(() => {
    const map = new Map<string, { approved: number; pending: number; rejected: number }>();
    for (const p of dataset.productionEntries) {
      const cur = map.get(p.project_id) ?? { approved: 0, pending: 0, rejected: 0 };
      const t = Number(p.tons_completed);
      if (p.status === 'APPROVED') cur.approved += t;
      else if (p.status === 'PENDING') cur.pending += t;
      else cur.rejected += t;
      map.set(p.project_id, cur);
    }
    return dataset.projects.map((proj) => {
      const stats = map.get(proj.id) ?? { approved: 0, pending: 0, rejected: 0 };
      return {
        id: proj.id,
        code: proj.project_code,
        name: proj.name,
        ...stats,
      };
    });
  }, [dataset.productionEntries, dataset.projects]);

  const monthlyTarget = 100;
  const monthlyPct = Math.min(100, Math.round((monthMetrics.approvedTons / monthlyTarget) * 100));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
            My Performance
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Personal detailing velocity, milestones, and verified tonnage
          </p>
        </div>
      </div>

      {/* 4 Simple Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Finished This Month</span>
            <div className="w-7 h-7 rounded-lg bg-[#F0FDF4] text-[#16A34A] flex items-center justify-center">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#16A34A] tabular-nums">
            {monthMetrics.approvedTons.toFixed(1)}{' '}
            <span className="text-xs font-medium text-[#64748B]">Tons</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">Approved this month</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Speed (Tons / Hour)</span>
            <div className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center">
              <Gauge className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#2563EB] tabular-nums">
            {monthMetrics.tonsPerHour.toFixed(2)}
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">Average tons per hour</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Hours Worked</span>
            <div className="w-7 h-7 rounded-lg bg-[#F4F6F8] text-[#64748B] flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {monthMetrics.actualWorkingHours.toFixed(1)}h
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">Total shift hours</div>
        </div>

        <div className="bg-white rounded-2xl border border-[#EAECEF] p-4 sm:p-5">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>All-Time Finished</span>
            <div className="w-7 h-7 rounded-lg bg-[#FFFBEB] text-[#D97706] flex items-center justify-center">
              <Trophy className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#111827] tabular-nums">
            {overallMetrics.approvedTons.toFixed(1)}{' '}
            <span className="text-xs font-medium text-[#64748B]">Tons</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#64748B]">
            {overallMetrics.pendingTons.toFixed(1)} Tons waiting approval
          </div>
        </div>
      </div>

      {/* Monthly Milestone Goal */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5 space-y-2.5 animate-pop-in">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#111827] flex items-center gap-1.5">
            <Target className="w-4 h-4 text-[#2563EB]" /> Monthly 100 MT Milestone
          </span>
          <span className="font-mono font-semibold text-[#2563EB] tabular-nums">
            {monthMetrics.approvedTons.toFixed(2)} / {monthlyTarget} MT ({monthlyPct}%)
          </span>
        </div>
        <div className="h-2.5 rounded-full bg-[#F1F5F9] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#16A34A] animate-bar-grow"
            style={{ width: `${monthlyPct}%` }}
          />
        </div>
      </div>

      {/* Achievement Badges Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {achievements.map((ach, idx) => (
          <div
            key={ach.id}
            style={{ animationDelay: `${idx * 70}ms` }}
            className={`animate-pop-in rounded-xl border p-4 transition-all duration-200 hover:-translate-y-0.5 ${
              ach.unlocked
                ? 'bg-white border-[#BBF7D0] shadow-xs'
                : 'bg-[#F8FAFC] border-[#E5E7EB] opacity-75'
            }`}
          >
            <div className="flex items-center justify-between mb-2.5">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  ach.unlocked
                    ? 'bg-[#F0FDF4] text-[#16A34A] border border-[#BBF7D0]'
                    : 'bg-white text-[#94A3B8] border border-[#E5E7EB]'
                }`}
              >
                {ach.unlocked ? (
                  <ach.icon className="w-4 h-4" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
              </div>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  ach.unlocked
                    ? 'bg-[#F0FDF4] text-[#15803D]'
                    : 'bg-[#F1F5F9] text-[#64748B]'
                }`}
              >
                {ach.unlocked ? 'Unlocked' : `${ach.progress}%`}
              </span>
            </div>
            <div className="text-xs font-semibold text-[#111827]">{ach.title}</div>
            <div className="text-[11px] text-[#64748B] mt-0.5 leading-snug">{ach.desc}</div>
          </div>
        ))}
      </div>

      {/* Daily Trend Chart */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] p-5">
        <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-1.5">
          <TrendingUp className="w-4 h-4 text-[#2563EB]" /> Daily Approved Output
        </h2>
        <p className="text-xs text-[#64748B] mb-4">Your verified metric tons over time</p>
        <div className="h-60">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dailySeries}>
              <CartesianGrid vertical={false} stroke="#F1F5F9" />
              <XAxis
                dataKey="date"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: '#64748B' }}
                width={36}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E5E7EB',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="approved"
                name="Approved (MT)"
                stroke="#2563EB"
                strokeWidth={2}
                fill="#93C5FD"
                fillOpacity={0.3}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Project Contribution Table */}
      <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
          <h2 className="text-sm font-semibold text-[#111827] flex items-center gap-1.5">
            <FolderKanban className="w-4 h-4 text-[#64748B]" /> Contribution by Project
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-2.5">Project</th>
                <th className="px-5 py-2.5 text-right">Approved (MT)</th>
                <th className="px-5 py-2.5 text-right">Pending (MT)</th>
                <th className="px-5 py-2.5 text-right">Rejected (MT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {projectBreakdown.map((p) => (
                <tr key={p.id} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-5 py-3">
                    <span className="font-mono text-[11px] text-[#2563EB] mr-2">{p.code}</span>
                    <span className="font-medium text-[#111827]">{p.name}</span>
                  </td>
                  <td className="px-5 py-3 text-right font-semibold text-[#16A34A] tabular-nums">
                    {p.approved.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-right text-[#D97706] tabular-nums">
                    {p.pending.toFixed(2)}
                  </td>
                  <td className="px-5 py-3 text-right text-[#DC2626] tabular-nums">
                    {p.rejected.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
