import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Flame,
  Target,
  TrendingUp,
  Trophy,
  BarChart3,
  Calendar,
  ArrowUpRight,
} from 'lucide-react';
import { LeaderboardPodium } from '../components/ui/leaderboard-podium';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService, type TeamLeaderboardData } from '../services/dataService';
import {
  formatDisplayDate,
  getCurrentWeekRangeIST,
  getISTDateString,
  getMonthKey,
} from '../utils/date';
import { EmptyState, Skeleton } from '../components/ui/StatCard';

type TimeFilter = 'today' | 'week' | 'month' | 'custom';

interface LeaderboardRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  initials: string;
  avatarUrl?: string | null;
  dailyTons: number;
  weeklyTons: number;
  monthlyTons: number;
  filteredTons: number;
  rank: number;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function TeamProductivityPage() {
  const { session } = useApp();
  const { showToast } = useToast();

  const today = getISTDateString();
  const weekRange = useMemo(() => getCurrentWeekRangeIST(), []);
  const currentMonth = getMonthKey(today);

  const [teamData, setTeamData] = useState<TeamLeaderboardData>({
    roster: [],
    approvedEntries: [],
  });
  const [loading, setLoading] = useState(true);

  const [timeFilter, setTimeFilter] = useState<TimeFilter>('month');
  const [customFrom, setCustomFrom] = useState(() => `${currentMonth}-01`);
  const [customTo, setCustomTo] = useState(today);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('ALL');

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const data = await dataService.fetchTeamLeaderboardData();
        if (active) setTeamData(data);
      } catch (err) {
        if (active) {
          showToast(
            err instanceof Error ? err.message : 'Failed to load team productivity.',
            'error'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [showToast]);

  const projectOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const e of teamData.approvedEntries) {
      if (!map.has(e.project_id)) {
        map.set(e.project_id, {
          id: e.project_id,
          code: e.project_code,
          name: e.project_name,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [teamData.approvedEntries]);

  const projectFilteredEntries = useMemo(() => {
    if (selectedProjectId === 'ALL') return teamData.approvedEntries;
    return teamData.approvedEntries.filter((e) => e.project_id === selectedProjectId);
  }, [teamData.approvedEntries, selectedProjectId]);

  const activeRange = useMemo(() => {
    if (timeFilter === 'today') return { from: today, to: today };
    if (timeFilter === 'week') return { from: weekRange.start, to: weekRange.end };
    if (timeFilter === 'month') return { from: `${currentMonth}-01`, to: `${currentMonth}-31` };
    return { from: customFrom, to: customTo };
  }, [timeFilter, today, weekRange, currentMonth, customFrom, customTo]);

  const leaderboard = useMemo<LeaderboardRow[]>(() => {
    const rows: Omit<LeaderboardRow, 'rank'>[] = teamData.roster.map((member) => {
      let dailyTons = 0;
      let weeklyTons = 0;
      let monthlyTons = 0;
      let filteredTons = 0;

      for (const e of projectFilteredEntries) {
        if (e.employee_id !== member.id) continue;
        const tons = Number(e.tons_completed) || 0;

        if (e.work_date === today) dailyTons += tons;
        if (e.work_date >= weekRange.start && e.work_date <= weekRange.end) weeklyTons += tons;
        if (getMonthKey(e.work_date) === currentMonth) monthlyTons += tons;
        if (
          (!activeRange.from || e.work_date >= activeRange.from) &&
          (!activeRange.to || e.work_date <= activeRange.to)
        ) {
          filteredTons += tons;
        }
      }

      return {
        employeeId: member.id,
        employeeCode: member.employee_code,
        fullName: member.full_name,
        designation: member.designation,
        initials: getInitials(member.full_name),
        avatarUrl: member.avatar_url ?? null,
        dailyTons: Number(dailyTons.toFixed(2)),
        weeklyTons: Number(weeklyTons.toFixed(2)),
        monthlyTons: Number(monthlyTons.toFixed(2)),
        filteredTons: Number(filteredTons.toFixed(2)),
      };
    });

    rows.sort((a, b) => {
      if (b.filteredTons !== a.filteredTons) return b.filteredTons - a.filteredTons;
      if (b.monthlyTons !== a.monthlyTons) return b.monthlyTons - a.monthlyTons;
      return a.fullName.localeCompare(b.fullName);
    });

    return rows.map((r, idx) => ({ ...r, rank: idx + 1 }));
  }, [teamData.roster, projectFilteredEntries, today, weekRange, currentMonth, activeRange]);

  const maxTons = useMemo(
    () => Math.max(1, ...leaderboard.map((r) => r.filteredTons)),
    [leaderboard]
  );

  const teamStats = useMemo(() => {
    const total = leaderboard.reduce((s, r) => s + r.filteredTons, 0);
    const avg = leaderboard.length > 0 ? total / leaderboard.length : 0;
    return {
      totalTons: Number(total.toFixed(2)),
      avgTons: Number(avg.toFixed(2)),
      teamCount: leaderboard.length,
    };
  }, [leaderboard]);

  const myRow = useMemo(() => {
    if (!session?.employee) return null;
    return leaderboard.find((r) => r.employeeId === session.employee!.id) ?? null;
  }, [leaderboard, session]);

  const nextRankRow = useMemo(() => {
    if (!myRow || myRow.rank <= 1) return null;
    return leaderboard.find((r) => r.rank === myRow.rank - 1) ?? null;
  }, [leaderboard, myRow]);

  const diffFromAvg = myRow ? Number((myRow.filteredTons - teamStats.avgTons).toFixed(2)) : 0;

  const podiumRankings = useMemo(
    () =>
      leaderboard.slice(0, 3).map((r) => ({
        userId: r.employeeId,
        userName: r.fullName,
        rank: r.rank,
        value: r.filteredTons,
        avatarUrl: r.avatarUrl,
      })),
    [leaderboard]
  );

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[#2563EB] flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
              Team Leaderboard
            </h1>
            <p className="text-xs text-[#64748B]">
              See how many approved tons everyone finished • Team total:{' '}
              <span className="font-semibold text-[#111827] tabular-nums">
                {teamStats.totalTons.toFixed(2)} MT
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTimeFilter(tf.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  timeFilter === tf.id
                    ? 'bg-[#111827] text-white'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          {timeFilter === 'custom' && (
            <div className="flex items-center gap-1.5 bg-white border border-[#E5E7EB] rounded-lg px-2 py-1">
              <Calendar className="w-3.5 h-3.5 text-[#64748B]" />
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="text-xs bg-transparent focus:outline-none"
              />
              <span className="text-xs text-[#64748B]">–</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="text-xs bg-transparent focus:outline-none"
              />
            </div>
          )}

          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 py-2 text-[#111827] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="ALL">All projects</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Logged-in Employee Standing Banner */}
      {myRow && (
        <div className="bg-[#EFF6FF]/70 border border-[#BFDBFE] text-[#111827] rounded-2xl p-5 sm:p-6 animate-pop-in">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="relative">
                <div className="w-12 h-12 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center text-sm font-bold shadow-xs">
                  {myRow.initials}
                </div>
                <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-md bg-white border border-[#BFDBFE] text-[#2563EB] text-[10px] font-bold tabular-nums shadow-xs">
                  #{myRow.rank}
                </span>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#111827]">
                    {myRow.rank === 1
                      ? 'You are leading the team!'
                      : diffFromAvg >= 0
                      ? 'You are ahead of the team average'
                      : 'Keep pushing — you are closing the gap'}
                  </span>
                  {myRow.rank === 1 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-[#FDE68A] text-[#B45309] text-[11px] font-medium">
                      <Flame className="w-3 h-3 text-[#D97706]" /> #1 Pace
                    </span>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
                  <span>
                    Your Approved: <strong className="text-[#111827] tabular-nums">{myRow.filteredTons.toFixed(2)} MT</strong>
                  </span>
                  <span className="text-[#CBD5E1]">•</span>
                  <span className={diffFromAvg >= 0 ? 'text-[#16A34A] font-medium' : 'text-[#D97706] font-medium'}>
                    {diffFromAvg >= 0 ? '+' : ''}
                    {diffFromAvg.toFixed(2)} MT vs team avg ({teamStats.avgTons.toFixed(2)} MT)
                  </span>
                </div>
              </div>
            </div>

            {nextRankRow ? (
              <div className="w-full lg:w-72 bg-white border border-[#E5E7EB] rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[#64748B]">
                    <Target className="w-3.5 h-3.5 text-[#2563EB]" /> Target: Rank #{nextRankRow.rank}
                  </span>
                  <span className="font-semibold text-[#111827] tabular-nums">
                    +{(nextRankRow.filteredTons - myRow.filteredTons).toFixed(2)} MT needed
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#2563EB] animate-bar-grow"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((myRow.filteredTons / Math.max(0.1, nextRankRow.filteredTons)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#BBF7D0] text-xs font-medium text-[#16A34A]">
                <ArrowUpRight className="w-4 h-4" /> Top of the leaderboard
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top-3 Leaderboard Podium with Animated Celebration Background */}
      {!loading && podiumRankings.length > 0 && (
        <div className="relative overflow-hidden bg-gradient-to-b from-[#F8FAFC] via-white to-white rounded-2xl border border-[#EAECEF] pt-8 px-4 pb-0 flex justify-center">
          {/* Animated ambient glow orbs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 left-1/4 w-56 h-56 rounded-full bg-[#DBEAFE]/60 blur-3xl animate-orb-slow"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 right-1/4 w-52 h-52 rounded-full bg-[#FEF3C7]/70 blur-3xl animate-orb-reverse"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-64 h-32 rounded-full bg-[#DCFCE7]/50 blur-3xl animate-orb-slow"
          />

          {/* Floating celebration particles */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <span className="absolute left-[14%] top-[35%] w-2 h-2 rounded-full bg-[#F59E0B]/50 animate-sparkle" />
            <span
              className="absolute left-[26%] top-[60%] w-1.5 h-1.5 rounded-full bg-[#2563EB]/50 animate-sparkle"
              style={{ animationDelay: '0.8s' }}
            />
            <span
              className="absolute left-[42%] top-[22%] w-2 h-2 rounded-full bg-[#FBBF24]/60 animate-sparkle"
              style={{ animationDelay: '1.6s' }}
            />
            <span
              className="absolute right-[38%] top-[28%] w-1.5 h-1.5 rounded-full bg-[#16A34A]/50 animate-sparkle"
              style={{ animationDelay: '2.2s' }}
            />
            <span
              className="absolute right-[22%] top-[55%] w-2 h-2 rounded-full bg-[#3B82F6]/45 animate-sparkle"
              style={{ animationDelay: '1.1s' }}
            />
            <span
              className="absolute right-[12%] top-[32%] w-1.5 h-1.5 rounded-full bg-[#F59E0B]/55 animate-sparkle"
              style={{ animationDelay: '2.9s' }}
            />
          </div>

          <LeaderboardPodium
            className="relative z-10"
            rankings={podiumRankings}
            medalStyle="modern"
            unit=" MT"
          />
        </div>
      )}

      {/* Interactive Leaderboard Rows */}
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : leaderboard.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No team members found"
          description="No active employees or approved production records available yet."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between bg-[#F8FAFC]">
            <span className="text-xs font-semibold text-[#111827]">All Team Rankings</span>
            <span className="text-[11px] text-[#64748B]">{leaderboard.length} active members</span>
          </div>

          <div className="divide-y divide-[#E5E7EB]">
            {leaderboard.map((row, idx) => {
              const isMe = session?.employee?.id === row.employeeId;
              const pct = Math.round((row.filteredTons / maxTons) * 100);
              return (
                <div
                  key={row.employeeId}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`animate-pop-in px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isMe
                      ? 'bg-[#EFF6FF]/60 border-l-4 border-l-[#2563EB]'
                      : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                        row.rank === 1
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : row.rank === 2
                          ? 'bg-[#F1F5F9] text-[#475569]'
                          : row.rank === 3
                          ? 'bg-[#FFEDD5] text-[#C2410C]'
                          : 'bg-[#F8FAFC] text-[#64748B]'
                      }`}
                    >
                      {row.rank}
                    </div>

                    {row.avatarUrl ? (
                      <img
                        src={row.avatarUrl}
                        alt={row.fullName}
                        className="w-9 h-9 rounded-full object-cover border border-[#E5E7EB] shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                          isMe
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#F1F5F9] text-[#111827] border border-[#E5E7EB]'
                        }`}
                      >
                        {row.initials}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827] flex items-center gap-1.5 truncate">
                        <span>{row.fullName}</span>
                        <span className="font-mono text-[11px] font-normal text-[#64748B]">
                          {row.employeeCode}
                        </span>
                        {isMe && (
                          <span className="px-1.5 py-0.5 rounded bg-[#DBEAFE] text-[#1D4ED8] text-[10px] font-semibold">
                            You
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate">{row.designation}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-4 sm:gap-6">
                    <div className="flex items-center gap-3 text-[11px] text-[#64748B] tabular-nums">
                      <span>
                        Day <strong className="text-[#111827]">{row.dailyTons.toFixed(1)}</strong>
                      </span>
                      <span>
                        Wk <strong className="text-[#111827]">{row.weeklyTons.toFixed(1)}</strong>
                      </span>
                      <span>
                        Mo <strong className="text-[#16A34A]">{row.monthlyTons.toFixed(1)}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-3 w-full sm:w-44">
                      <div className="flex-1 h-2 rounded-full bg-[#F1F5F9] overflow-hidden">
                        <div
                          className={`h-full rounded-full animate-bar-grow ${
                            row.rank === 1
                              ? 'bg-[#F59E0B]'
                              : isMe
                              ? 'bg-[#2563EB]'
                              : 'bg-[#16A34A]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-xs font-bold tabular-nums text-[#111827]">
                        {row.filteredTons.toFixed(2)} MT
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
