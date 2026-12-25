import React, { useMemo, useState } from 'react';
import {
  Check,
  X,
  Search,
  CheckCircle2,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { ProductionEntry } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DetailDrawer } from '../components/ui/DetailDrawer';
import { EmptyState } from '../components/ui/StatCard';
import { formatDisplayDate, formatISTDateTime } from '../utils/date';

const PAGE_SIZE = 10;

export function ApprovalsPage({
  defaultFilter = 'PENDING',
  pageTitle = 'Check Rebar Submissions',
  pageSubtitle = 'Approve finished tons or send entries back to staff with a note.',
}: {
  defaultFilter?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';
  pageTitle?: string;
  pageSubtitle?: string;
}) {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL'>(defaultFilter);
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<'work_date' | 'tons_completed'>('work_date');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);

  const [selectedEntry, setSelectedEntry] = useState<ProductionEntry | null>(null);
  const [approveTarget, setApproveTarget] = useState<ProductionEntry | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ProductionEntry | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [busy, setBusy] = useState(false);

  const empMap = useMemo(() => new Map(dataset.employees.map((e) => [e.id, e])), [dataset.employees]);
  const projMap = useMemo(() => new Map(dataset.projects.map((p) => [p.id, p])), [dataset.projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.productionEntries
      .filter((entry) => {
        if (statusFilter !== 'ALL' && entry.status !== statusFilter) return false;
        if (projectFilter !== 'ALL' && entry.project_id !== projectFilter) return false;
        if (!q) return true;
        const emp = empMap.get(entry.employee_id);
        const proj = projMap.get(entry.project_id);
        return (
          emp?.full_name.toLowerCase().includes(q) ||
          emp?.employee_code.toLowerCase().includes(q) ||
          proj?.name.toLowerCase().includes(q) ||
          proj?.project_code.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortField === 'tons_completed') {
          const diff = Number(a.tons_completed) - Number(b.tons_completed);
          return sortDir === 'desc' ? -diff : diff;
        }
        return sortDir === 'desc'
          ? b.work_date.localeCompare(a.work_date) || b.submitted_at.localeCompare(a.submitted_at)
          : a.work_date.localeCompare(b.work_date) || a.submitted_at.localeCompare(b.submitted_at);
      });
  }, [dataset.productionEntries, statusFilter, projectFilter, search, empMap, projMap, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const selectedHistory = useMemo(() => {
    if (!selectedEntry) return [];
    return dataset.productionApprovals
      .filter((pa) => pa.production_entry_id === selectedEntry.id)
      .sort((a, b) => b.acted_at.localeCompare(a.acted_at));
  }, [dataset.productionApprovals, selectedEntry]);

  const toggleSort = (field: 'work_date' | 'tons_completed') => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const confirmApprove = async () => {
    if (!session || !approveTarget) return;
    setBusy(true);
    try {
      await dataService.reviewProduction(session, approveTarget.id, 'APPROVED');
      await refreshData();
      showToast('Production entry approved.', 'success');
      setApproveTarget(null);
      setSelectedEntry(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitRejection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !rejectTarget) return;
    setBusy(true);
    try {
      await dataService.reviewProduction(session, rejectTarget.id, 'REJECTED', rejectionReason);
      await refreshData();
      showToast('Production entry rejected.', 'info');
      setRejectTarget(null);
      setSelectedEntry(null);
      setRejectionReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rejection failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">{pageTitle}</h1>
        <p className="text-xs text-[#64748B] mt-0.5">{pageSubtitle}</p>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((st) => {
            const count =
              st === 'ALL'
                ? dataset.productionEntries.length
                : dataset.productionEntries.filter((p) => p.status === st).length;
            return (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                  statusFilter === st
                    ? 'bg-[#111827] text-white border-[#111827]'
                    : 'bg-white text-[#64748B] border-[#E5E7EB] hover:text-[#111827]'
                }`}
              >
                {st === 'PENDING'
                  ? 'Waiting Review'
                  : st === 'APPROVED'
                  ? 'Approved'
                  : st === 'REJECTED'
                  ? 'Sent Back'
                  : 'All'}{' '}
                ({count})
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectFilter}
            onChange={(e) => {
              setProjectFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-white border border-[#E5E7EB] rounded-md px-2.5 py-1.5 text-[#111827] focus:outline-none focus:border-[#2563EB]"
          >
            <option value="ALL">All projects</option>
            {dataset.projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.project_code} — {p.name}
              </option>
            ))}
          </select>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search employee, project..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>
      </div>

      {/* Modern Data Table (Desktop) + Card List (Mobile) */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No entries match"
          description="Try adjusting your status, project, or search filter."
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {paged.map((entry) => {
              const emp = empMap.get(entry.employee_id);
              const proj = projMap.get(entry.project_id);
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5 active:bg-[#F8FAFC]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827] truncate">
                        {emp?.full_name ?? '—'}{' '}
                        <span className="font-mono text-[11px] font-normal text-[#64748B]">
                          {emp?.employee_code}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                        {proj?.project_code} • {entry.category} • {formatDisplayDate(entry.work_date)}
                      </div>
                    </div>
                    <span className="text-sm font-bold text-[#111827] tabular-nums shrink-0">
                      {Number(entry.tons_completed).toFixed(2)} MT
                    </span>
                  </div>

                  <p className="text-xs text-[#64748B] line-clamp-2">{entry.description}</p>

                  <div
                    className="flex items-center justify-between pt-2 border-t border-[#E5E7EB] gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <StatusBadge status={entry.status} />
                    {entry.status === 'PENDING' ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setApproveTarget(entry)}
                          className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-md bg-[#16A34A] text-white text-xs font-medium"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          onClick={() => {
                            setRejectTarget(entry);
                            setRejectionReason('');
                          }}
                          className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-medium"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setSelectedEntry(entry)}
                        className="text-xs font-medium text-[#2563EB]"
                      >
                        Details
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-4 py-2.5">Employee</th>
                  <th className="px-4 py-2.5">Project</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">
                    <button
                      onClick={() => toggleSort('work_date')}
                      className="inline-flex items-center gap-1 hover:text-[#111827]"
                    >
                      Work Date <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => toggleSort('tons_completed')}
                      className="inline-flex items-center gap-1 hover:text-[#111827]"
                    >
                      Submitted (MT) <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {paged.map((entry) => {
                  const emp = empMap.get(entry.employee_id);
                  const proj = projMap.get(entry.project_id);
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setSelectedEntry(entry)}
                      className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-[#111827]">{emp?.full_name ?? '—'}</div>
                        <div className="font-mono text-[11px] text-[#64748B]">{emp?.employee_code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono text-[11px] text-[#2563EB] mr-1.5">
                          {proj?.project_code}
                        </span>
                        <span className="text-[#111827]">{proj?.name}</span>
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">{entry.category}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-[#64748B]">
                        {formatDisplayDate(entry.work_date)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#111827]">
                        {Number(entry.tons_completed).toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={entry.status} />
                      </td>
                      <td
                        className="px-4 py-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {entry.status === 'PENDING' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => setApproveTarget(entry)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#16A34A] hover:bg-[#15803D] text-white text-[11px] font-medium transition-colors"
                            >
                              <Check className="w-3 h-3" /> Approve
                            </button>
                            <button
                              onClick={() => {
                                setRejectTarget(entry);
                                setRejectionReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2] text-[#DC2626] text-[11px] font-medium transition-colors"
                            >
                              <X className="w-3 h-3" /> Reject
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setSelectedEntry(entry)}
                            className="text-[11px] font-medium text-[#64748B] hover:text-[#111827]"
                          >
                            View details
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-2.5 rounded-lg border border-[#E5E7EB] bg-white flex items-center justify-between text-xs text-[#64748B]">
              <span>
                Page {page} of {totalPages} ({filtered.length} records)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="min-w-[40px] min-h-[40px] md:min-w-[28px] md:min-h-[28px] flex items-center justify-center rounded border border-[#E5E7EB] bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-w-[40px] min-h-[40px] md:min-w-[28px] md:min-h-[28px] flex items-center justify-center rounded border border-[#E5E7EB] bg-white disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Slide-Over Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedEntry)}
        title="Production Submission"
        subtitle={
          selectedEntry
            ? `${empMap.get(selectedEntry.employee_id)?.full_name ?? ''} • ${formatDisplayDate(
                selectedEntry.work_date
              )}`
            : ''
        }
        onClose={() => setSelectedEntry(null)}
        footer={
          selectedEntry?.status === 'PENDING' ? (
            <>
              <button
                onClick={() => {
                  setRejectTarget(selectedEntry);
                  setRejectionReason('');
                }}
                className="px-3.5 py-1.5 rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-medium hover:bg-[#FEE2E2]"
              >
                Reject
              </button>
              <button
                onClick={() => setApproveTarget(selectedEntry)}
                className="px-3.5 py-1.5 rounded-md bg-[#16A34A] text-white text-xs font-medium hover:bg-[#15803D]"
              >
                Approve Tonnage
              </button>
            </>
          ) : undefined
        }
      >
        {selectedEntry && (
          <div className="space-y-5 text-xs">
            <div className="space-y-2.5 pb-4 border-b border-[#E5E7EB]">
              <div className="flex justify-between">
                <span className="text-[#64748B]">Status</span>
                <StatusBadge status={selectedEntry.status} />
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Employee</span>
                <span className="font-medium text-[#111827]">
                  {empMap.get(selectedEntry.employee_id)?.full_name} (
                  {empMap.get(selectedEntry.employee_id)?.employee_code})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Project</span>
                <span className="font-medium text-[#111827]">
                  {projMap.get(selectedEntry.project_id)?.project_code} —{' '}
                  {projMap.get(selectedEntry.project_id)?.name}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Category</span>
                <span className="font-medium text-[#111827]">{selectedEntry.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Submitted Tons</span>
                <span className="font-semibold text-[#111827] tabular-nums">
                  {Number(selectedEntry.tons_completed).toFixed(2)} MT
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#64748B]">Submitted At</span>
                <span className="text-[#111827]">{formatISTDateTime(selectedEntry.submitted_at)}</span>
              </div>
            </div>

            <div>
              <div className="text-[#64748B] mb-1">Work Description</div>
              <p className="text-[#111827] leading-relaxed">{selectedEntry.description}</p>
            </div>

            {selectedEntry.rejection_reason && (
              <div className="rounded-md bg-[#FEF2F2] border border-[#FECACA] p-3 text-[#DC2626]">
                <div className="font-semibold mb-0.5">Rejection Reason</div>
                <p>{selectedEntry.rejection_reason}</p>
              </div>
            )}

            <div className="pt-4 border-t border-[#E5E7EB]">
              <div className="font-semibold text-[#111827] mb-2.5">Approval Trail</div>
              {selectedHistory.length === 0 ? (
                <p className="text-[#64748B]">No approval events recorded.</p>
              ) : (
                <div className="space-y-2.5">
                  {selectedHistory.map((h) => (
                    <div key={h.id} className="rounded-md border border-[#E5E7EB] p-2.5 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#111827]">{h.action}</span>
                        <span className="text-[11px] text-[#64748B]">
                          {formatISTDateTime(h.acted_at)}
                        </span>
                      </div>
                      <div className="text-[#64748B]">
                        {h.acted_by_name || h.acted_by} • {Number(h.tons_snapshot).toFixed(2)} MT
                      </div>
                      {h.reason && <div className="text-[#DC2626]">Note: {h.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </DetailDrawer>

      {/* Approve Confirmation */}
      <ConfirmDialog
        open={Boolean(approveTarget)}
        title="Approve Production Entry"
        description={
          approveTarget
            ? `Approve ${Number(approveTarget.tons_completed).toFixed(2)} MT submitted by ${
                empMap.get(approveTarget.employee_id)?.full_name ?? 'Employee'
              }? Approved entries are locked and included in official productivity.`
            : ''
        }
        confirmLabel="Approve"
        loading={busy}
        onConfirm={confirmApprove}
        onCancel={() => setApproveTarget(null)}
      />

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/30 backdrop-blur-[1px] p-4">
          <form
            onSubmit={submitRejection}
            className="bg-white rounded-lg border border-[#E5E7EB] shadow-xl max-w-md w-full p-5 space-y-3 animate-page-in"
          >
            <h3 className="text-sm font-semibold text-[#111827]">Send Back for Fixes</h3>
            <p className="text-xs text-[#64748B]">
              Tell the employee what needs to be fixed so they can update and send it again.
            </p>
            <textarea
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Lap length for 16mm dia bars needs to be 50d per note R3."
              className="w-full text-xs border border-[#E5E7EB] rounded-md p-2.5 focus:border-[#DC2626] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-3.5 py-1.5 text-xs font-medium text-[#111827] border border-[#E5E7EB] rounded-md hover:bg-[#F8FAFC]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md disabled:opacity-50"
              >
                {busy ? 'Rejecting...' : 'Reject entry'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
