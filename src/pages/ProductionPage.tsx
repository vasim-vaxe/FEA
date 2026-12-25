import React, { useEffect, useMemo, useState } from 'react';
import {
  Layers,
  Plus,
  RotateCcw,
  Paperclip,
  AlertCircle,
  Search,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { ProductionEntry, WorkCategory } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { DetailDrawer } from '../components/ui/DetailDrawer';
import { EmptyState } from '../components/ui/StatCard';
import { formatDisplayDate, formatISTDateTime, getISTDateString } from '../utils/date';

const CATEGORIES: WorkCategory[] = ['Beam', 'Column', 'Slab', 'Footing', 'Staircase', 'Other'];
const PAGE_SIZE = 8;

export function ProductionPage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();

  const draftKey = `rebarflow_prod_draft_${session?.employee?.id ?? 'anon'}`;

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [search, setSearch] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<ProductionEntry | null>(null);
  const [editingEntry, setEditingEntry] = useState<ProductionEntry | null>(null);

  // Form state
  const [projectId, setProjectId] = useState<string>(() => dataset.projects[0]?.id ?? '');
  const [workDate, setWorkDate] = useState<string>(() => getISTDateString());
  const [tons, setTons] = useState<string>('');
  const [category, setCategory] = useState<WorkCategory>('Beam');
  const [description, setDescription] = useState<string>('');
  const [attachmentName, setAttachmentName] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [lastSubmitted, setLastSubmitted] = useState<{ tons: number; project: string } | null>(null);
  const [hasDraft, setHasDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Restore saved draft on mount if not editing
  useEffect(() => {
    const raw = localStorage.getItem(draftKey);
    if (!raw) return;
    try {
      const d = JSON.parse(raw) as {
        projectId?: string;
        workDate?: string;
        tons?: string;
        category?: WorkCategory;
        description?: string;
      };
      if (d.projectId) setProjectId(d.projectId);
      if (d.workDate) setWorkDate(d.workDate);
      if (d.tons) setTons(d.tons);
      if (d.category) setCategory(d.category);
      if (d.description) setDescription(d.description);
      setHasDraft(true);
    } catch {
      // ignore invalid draft
    }
  }, [draftKey]);

  const projectMap = useMemo(
    () => new Map(dataset.projects.map((p) => [p.id, p])),
    [dataset.projects]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.productionEntries
      .filter((e) => {
        if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
        if (!q) return true;
        const proj = projectMap.get(e.project_id);
        return (
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          proj?.name.toLowerCase().includes(q) ||
          proj?.project_code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        sortDir === 'desc'
          ? b.work_date.localeCompare(a.work_date) || b.submitted_at.localeCompare(a.submitted_at)
          : a.work_date.localeCompare(b.work_date) || a.submitted_at.localeCompare(b.submitted_at)
      );
  }, [dataset.productionEntries, statusFilter, search, projectMap, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const pagedEntries = filteredEntries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const saveDraft = () => {
    localStorage.setItem(
      draftKey,
      JSON.stringify({ projectId, workDate, tons, category, description })
    );
    setHasDraft(true);
    showToast('Draft saved on this device.', 'info');
  };

  const clearDraft = () => {
    localStorage.removeItem(draftKey);
    setHasDraft(false);
    setTons('');
    setDescription('');
    setAttachmentName('');
    setFormError('');
  };

  const startResubmit = (entry: ProductionEntry) => {
    setSelectedEntry(null);
    setEditingEntry(entry);
    setProjectId(entry.project_id);
    setWorkDate(entry.work_date);
    setTons(String(entry.tons_completed));
    setCategory(entry.category);
    setDescription(entry.description);
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setEditingEntry(null);
    setTons('');
    setDescription('');
    setAttachmentName('');
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setFormError('');

    const numericTons = Number(tons);
    if (!projectId) {
      setFormError('Please select a project.');
      return;
    }
    if (Number.isNaN(numericTons) || numericTons <= 0 || numericTons > 500) {
      setFormError('Enter completed tons between 0.001 and 500 MT.');
      return;
    }
    if (description.trim().length < 5) {
      setFormError('Please enter a short work description (at least 5 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const projLabel = projectMap.get(projectId)?.project_code ?? 'Project';
      if (editingEntry) {
        await dataService.resubmitRejectedProduction(session, editingEntry.id, {
          project_id: projectId,
          work_date: workDate,
          tons_completed: numericTons,
          category,
          description,
        });
        showToast('Entry corrected and resubmitted for approval.', 'success');
        setEditingEntry(null);
      } else {
        await dataService.submitProduction(session, {
          project_id: projectId,
          work_date: workDate,
          tons_completed: numericTons,
          category,
          description,
          attachment_name: attachmentName || undefined,
        });
        localStorage.removeItem(draftKey);
        setHasDraft(false);
        setLastSubmitted({ tons: numericTons, project: projLabel });
        showToast('Production entry submitted (Pending approval).', 'success');
      }
      setTons('');
      setDescription('');
      setAttachmentName('');
      await refreshData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
          Add Your Rebar Work
        </h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Enter the tons you finished today. You can add separate entries for each project.
        </p>
      </div>

      {/* Post-Submission Confirmation Banner */}
      {lastSubmitted && (
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-4 flex items-center justify-between gap-3 animate-pop-in">
          <div className="flex items-center gap-2.5 text-xs text-[#15803D]">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
            <span>
              Submitted <strong>{lastSubmitted.tons.toFixed(2)} MT</strong> for{' '}
              <strong>{lastSubmitted.project}</strong> (Pending approval).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setLastSubmitted(null)}
            className="text-[11px] font-medium text-[#15803D] underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mobile-First Touch-Friendly Form */}
      <form
        onSubmit={handleSubmit}
        className={`bg-white rounded-xl border p-4 sm:p-5 space-y-4 ${
          editingEntry ? 'border-[#D97706]' : 'border-[#E5E7EB]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              {editingEntry
                ? `Correct & resubmit (Rev #${editingEntry.revision_number + 1})`
                : 'New production entry'}
            </h2>
            <p className="text-[11px] text-[#64748B]">
              {session?.profile.full_name} ({session?.employee?.employee_code})
              {hasDraft && !editingEntry && (
                <span className="ml-2 text-[#2563EB] font-medium">• Draft loaded</span>
              )}
            </p>
          </div>
          {editingEntry ? (
            <button
              type="button"
              onClick={cancelEdit}
              className="text-xs font-medium text-[#64748B] hover:text-[#111827] min-h-[36px] px-2"
            >
              Cancel
            </button>
          ) : (
            hasDraft && (
              <button
                type="button"
                onClick={clearDraft}
                className="text-[11px] font-medium text-[#64748B] hover:text-[#DC2626] min-h-[36px] px-2"
              >
                Clear draft
              </button>
            )
          )}
        </div>

        {editingEntry?.rejection_reason && (
          <div className="flex items-start gap-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              <strong>Rejection reason:</strong> {editingEntry.rejection_reason}
            </span>
          </div>
        )}

        {formError && (
          <div className="flex items-start gap-2 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs text-[#DC2626]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1.5">Which project? *</label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full text-sm sm:text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] focus:outline-none focus:border-[#2563EB]"
            >
              <option value="">Choose a project</option>
              {dataset.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1.5">Date of work *</label>
            <input
              type="date"
              required
              max={getISTDateString()}
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className="w-full text-sm sm:text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1.5">Type of rebar *</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as WorkCategory)}
              className="w-full text-sm sm:text-xs bg-white border border-[#E5E7EB] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] focus:outline-none focus:border-[#2563EB]"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1.5">Tons finished (MT) *</label>
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              min="0.001"
              max="500"
              required
              placeholder="e.g. 12.5"
              value={tons}
              onChange={(e) => setTons(e.target.value)}
              className="w-full text-sm sm:text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] tabular-nums focus:outline-none focus:border-[#2563EB]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-[#111827] mb-1.5">
              Short note about your work *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Pier cap P-14 & P-15 main bars and stirrups"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-sm sm:text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] focus:outline-none focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#111827] mb-1.5">
              Attach file (optional)
            </label>
            <label className="flex items-center gap-2 w-full text-xs border border-dashed border-[#CBD5E1] rounded-lg px-3 min-h-[46px] sm:min-h-[38px] cursor-pointer hover:bg-[#F8FAFC] text-[#64748B]">
              <Paperclip className="w-4 h-4 shrink-0" />
              <span className="truncate">{attachmentName || 'Add BBS or PDF file'}</span>
              <input
                type="file"
                className="hidden"
                onChange={(e) => setAttachmentName(e.target.files?.[0]?.name || '')}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
          {!editingEntry && (
            <button
              type="button"
              onClick={saveDraft}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[46px] sm:min-h-[38px] rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#111827] text-xs font-medium"
            >
              <Bookmark className="w-3.5 h-3.5 text-[#64748B]" /> Save for later
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center gap-1.5 px-5 min-h-[48px] sm:min-h-[38px] rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm sm:text-xs font-medium transition-colors disabled:opacity-50"
          >
            {editingEntry ? <RotateCcw className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {submitting ? 'Sending...' : editingEntry ? 'Send Fixed Entry' : 'Send for Approval'}
          </button>
        </div>
      </form>

      {/* Filter & Search Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`px-3 min-h-[36px] rounded-lg text-xs font-medium border transition-colors ${
                statusFilter === st
                  ? 'bg-[#111827] text-white border-[#111827]'
                  : 'bg-white text-[#64748B] border-[#E5E7EB] hover:text-[#111827]'
              }`}
            >
              {st === 'ALL' ? 'All' : st.charAt(0) + st.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search submissions..."
            className="w-full pl-8 pr-3 min-h-[42px] sm:min-h-[34px] text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Entries: Mobile Card List + Desktop Table */}
      {filteredEntries.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No production entries"
          description="Submit your daily rebar detailing tonnage using the form above."
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {pagedEntries.map((entry) => {
              const proj = projectMap.get(entry.project_id);
              return (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5 active:bg-[#F8FAFC]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827] truncate">
                        {proj?.project_code} — {proj?.name}
                      </div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">
                        {formatDisplayDate(entry.work_date)} • {entry.category}
                      </div>
                    </div>
                    <span className="text-sm font-bold text-[#111827] tabular-nums shrink-0">
                      {Number(entry.tons_completed).toFixed(2)} MT
                    </span>
                  </div>

                  <p className="text-xs text-[#64748B] line-clamp-2">{entry.description}</p>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E5E7EB]">
                    <StatusBadge status={entry.status} />
                    {entry.status === 'REJECTED' ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startResubmit(entry);
                        }}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-md border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] text-xs font-medium"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Resubmit
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-[#2563EB]">Tap for details</span>
                    )}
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
                    <th className="px-4 py-2.5">
                      <button
                        onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 hover:text-[#111827]"
                      >
                        Work Date <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="px-4 py-2.5">Project</th>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5 text-right">Tons (MT)</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {pagedEntries.map((entry) => {
                    const proj = projectMap.get(entry.project_id);
                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setSelectedEntry(entry)}
                        className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-[#111827] font-medium">
                          {formatDisplayDate(entry.work_date)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-[11px] text-[#2563EB] mr-1.5">
                            {proj?.project_code}
                          </span>
                          <span className="text-[#111827]">{proj?.name}</span>
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">{entry.category}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#111827]">
                          {Number(entry.tons_completed).toFixed(2)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={entry.status} />
                        </td>
                        <td
                          className="px-4 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {entry.status === 'REJECTED' ? (
                            <button
                              onClick={() => startResubmit(entry)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] text-[11px] font-medium hover:bg-[#FEF3C7]"
                            >
                              <RotateCcw className="w-3 h-3" /> Resubmit
                            </button>
                          ) : (
                            <button
                              onClick={() => setSelectedEntry(entry)}
                              className="text-[11px] font-medium text-[#64748B] hover:text-[#111827]"
                            >
                              Details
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
            <div className="flex items-center justify-between text-xs text-[#64748B] px-1">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md border border-[#E5E7EB] bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="min-w-[40px] min-h-[40px] sm:min-w-[28px] sm:min-h-[28px] flex items-center justify-center rounded-md border border-[#E5E7EB] bg-white disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail Drawer */}
      <DetailDrawer
        open={Boolean(selectedEntry)}
        title="Production Entry Details"
        subtitle={
          selectedEntry
            ? `${formatDisplayDate(selectedEntry.work_date)} • Rev #${selectedEntry.revision_number}`
            : ''
        }
        onClose={() => setSelectedEntry(null)}
        footer={
          selectedEntry?.status === 'REJECTED' ? (
            <button
              onClick={() => selectedEntry && startResubmit(selectedEntry)}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] sm:min-h-[34px] rounded-md bg-[#2563EB] text-white text-xs font-medium hover:bg-[#1D4ED8]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Correct &amp; Resubmit
            </button>
          ) : undefined
        }
      >
        {selectedEntry && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#E5E7EB]">
              <span className="text-[#64748B]">Approval Status</span>
              <StatusBadge status={selectedEntry.status} />
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[#64748B]">Project</span>
              <span className="font-medium text-[#111827] text-right">
                {projectMap.get(selectedEntry.project_id)?.project_code} —{' '}
                {projectMap.get(selectedEntry.project_id)?.name}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Category</span>
              <span className="font-medium text-[#111827]">{selectedEntry.category}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Completed Tonnage</span>
              <span className="font-semibold text-[#111827] tabular-nums">
                {Number(selectedEntry.tons_completed).toFixed(2)} MT
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Submitted At</span>
              <span className="text-[#111827]">{formatISTDateTime(selectedEntry.submitted_at)}</span>
            </div>
            <div className="pt-2 border-t border-[#E5E7EB]">
              <div className="text-[#64748B] mb-1">Description</div>
              <p className="text-[#111827] leading-relaxed">{selectedEntry.description}</p>
            </div>
            {selectedEntry.rejection_reason && (
              <div className="rounded-md bg-[#FEF2F2] border border-[#FECACA] p-3 text-[#DC2626]">
                <div className="font-semibold mb-0.5">Rejection Reason</div>
                <p>{selectedEntry.rejection_reason}</p>
              </div>
            )}
          </div>
        )}
      </DetailDrawer>
    </div>
  );
}
