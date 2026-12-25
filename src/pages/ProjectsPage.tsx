import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  Plus,
  Edit2,
  X,
  Users,
  MapPin,
  Calendar,
  Archive,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { Project, ProjectStatus } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/StatCard';
import { formatDisplayDate, getISTDateString } from '../utils/date';

export function ProjectsPage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();
  const isAdmin = session?.profile.role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);

  const [projectCode, setProjectCode] = useState('');
  const [name, setName] = useState('');
  const [clientName, setClientName] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [estimatedTons, setEstimatedTons] = useState('500');
  const [startDate, setStartDate] = useState(() => getISTDateString());
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [assignedIds, setAssignedIds] = useState<string[]>([]);

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );

  const productionByProject = useMemo(() => {
    const map = new Map<string, { approved: number; pending: number }>();
    for (const p of dataset.productionEntries) {
      const cur = map.get(p.project_id) ?? { approved: 0, pending: 0 };
      if (p.status === 'APPROVED') cur.approved += Number(p.tons_completed);
      if (p.status === 'PENDING') cur.pending += Number(p.tons_completed);
      map.set(p.project_id, cur);
    }
    return map;
  }, [dataset.productionEntries]);

  const openCreate = () => {
    setEditing(null);
    setProjectCode('');
    setName('');
    setClientName('');
    setLocation('');
    setDescription('');
    setEstimatedTons('500');
    setStartDate(getISTDateString());
    setEndDate('');
    setStatus('active');
    setAssignedIds([]);
    setModalOpen(true);
  };

  const openEdit = (proj: Project) => {
    setEditing(proj);
    setProjectCode(proj.project_code);
    setName(proj.name);
    setClientName(proj.client_name);
    setLocation(proj.location || '');
    setDescription(proj.description || '');
    setEstimatedTons(String(proj.estimated_tons));
    setStartDate(proj.start_date);
    setEndDate(proj.end_date || '');
    setStatus(proj.status);
    setAssignedIds(
      dataset.employeeProjects
        .filter((ep) => ep.project_id === proj.id && ep.is_active)
        .map((ep) => ep.employee_id)
    );
    setModalOpen(true);
  };

  const toggleEmployee = (empId: string) => {
    setAssignedIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      if (editing) {
        await dataService.updateProjectAndAssignments(
          session,
          editing.id,
          {
            name,
            client_name: clientName,
            location,
            description,
            estimated_tons: Number(estimatedTons) || 0,
            start_date: startDate,
            end_date: endDate || null,
            status,
          },
          assignedIds
        );
        showToast('Project updated.', 'success');
      } else {
        await dataService.createProject(session, {
          project_code: projectCode,
          name,
          client_name: clientName,
          location,
          description,
          estimated_tons: Number(estimatedTons) || 0,
          start_date: startDate,
          end_date: endDate || undefined,
          status,
          assigned_employee_ids: assignedIds,
        });
        showToast('Project created.', 'success');
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save project.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!session || !deactivateTarget) return;
    setBusy(true);
    try {
      const nextStatus: ProjectStatus =
        deactivateTarget.status === 'archived' ? 'active' : 'archived';
      await dataService.updateProjectAndAssignments(session, deactivateTarget.id, {
        status: nextStatus,
      });
      await refreshData();
      showToast(
        nextStatus === 'archived' ? 'Project deactivated.' : 'Project reactivated.',
        'info'
      );
      setDeactivateTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">
            {isAdmin ? 'Projects' : 'My Projects'}
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {isAdmin
              ? 'Create projects, assign staff, and track how many tons are finished.'
              : 'Projects you are assigned to work on.'}
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/project-assignments"
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] sm:min-h-[34px] rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F8FAFC] text-[#111827] text-xs font-medium transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#2563EB]" /> Manage Assignments
            </Link>
            <button
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] sm:min-h-[34px] rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> New project
            </button>
          </div>
        )}
      </div>

      {dataset.projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects available"
          description={
            isAdmin
              ? 'Create your first rebar detailing project.'
              : 'You have not been assigned to any projects yet.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {dataset.projects.map((proj) => {
            const stats = productionByProject.get(proj.id) ?? { approved: 0, pending: 0 };
            const pct =
              proj.estimated_tons > 0
                ? Math.min(100, Math.round((stats.approved / proj.estimated_tons) * 100))
                : 0;
            const assignedEmployees = dataset.employeeProjects
              .filter((ep) => ep.project_id === proj.id && ep.is_active)
              .map((ep) => empMap.get(ep.employee_id))
              .filter(Boolean);

            return (
              <div
                key={proj.id}
                className="bg-white rounded-2xl border border-[#EAECEF] p-5 flex flex-col justify-between gap-4 hover:border-[#CBD5E1] transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#2563EB] bg-[#EFF6FF] border border-[#BFDBFE] px-2 py-0.5 rounded-md">
                      {proj.project_code}
                    </span>
                    <StatusBadge status={proj.status} />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-[#111827] leading-snug">
                      {proj.name}
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">{proj.client_name}</p>
                  </div>

                  <div className="space-y-1 text-[11px] text-[#64748B]">
                    {proj.location && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{proj.location}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Start: {formatDisplayDate(proj.start_date)}
                        {proj.end_date && ` → ${formatDisplayDate(proj.end_date)}`}
                      </span>
                    </div>
                  </div>

                  {isAdmin && assignedEmployees.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {assignedEmployees.map((emp) => (
                        <span
                          key={emp!.id}
                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F6F8] text-[#111827] text-[10px] font-medium"
                        >
                          {emp!.full_name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-3 border-t border-[#EAECEF]">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#64748B]">Finished Tons</span>
                      <span className="font-semibold text-[#111827] tabular-nums">
                        {stats.approved.toFixed(1)} / {proj.estimated_tons} MT ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#F1F5F9] overflow-hidden">
                      <div
                        className="h-full bg-[#16A34A] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-xs text-[#64748B] flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        <span>{assignedEmployees.length} staff</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => openEdit(proj)}
                          className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg border border-[#EAECEF] bg-white text-xs font-medium text-[#111827] hover:bg-[#F8FAFC]"
                        >
                          <Edit2 className="w-3 h-3" /> Edit
                        </button>
                        <button
                          onClick={() => setDeactivateTarget(proj)}
                          className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg border border-[#EAECEF] bg-white text-xs font-medium text-[#64748B] hover:text-[#DC2626]"
                          title={proj.status === 'archived' ? 'Reactivate' : 'Deactivate'}
                        >
                          <Archive className="w-3 h-3" />
                          {proj.status === 'archived' ? 'Activate' : 'Deactivate'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/30 backdrop-blur-[1px] p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-xl border border-[#E5E7EB] shadow-xl max-w-lg w-full p-5 space-y-3.5 max-h-[90vh] overflow-y-auto animate-page-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111827]">
                {editing ? 'Edit Project' : 'New Project'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#64748B]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Project Code *</label>
                <input
                  required
                  disabled={Boolean(editing)}
                  value={projectCode}
                  onChange={(e) => setProjectCode(e.target.value)}
                  placeholder="e.g. PRJ-2404"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px] disabled:bg-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Current Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px] bg-white"
                >
                  <option value="active">Active (In Progress)</option>
                  <option value="on_hold">Paused (On Hold)</option>
                  <option value="completed">Finished (Completed)</option>
                  <option value="archived">Archived (Hidden)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">Project Name *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Metro Elevated Viaduct Phase 2"
                className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Client / Company *</label>
                <input
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. L&T Infra"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Site Location</label>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Mumbai, MH"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Start Date *</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Target Finish Date</label>
                <input
                  type="date"
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Total Target (Tons)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={estimatedTons}
                  onChange={(e) => setEstimatedTons(e.target.value)}
                  placeholder="e.g. 500"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">Notes / Work Scope</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary of what is being detailed..."
                className="w-full text-xs border border-[#E5E7EB] rounded-lg p-3"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1.5">
                Who is working on this project? ({assignedIds.length} selected)
              </label>
              <div className="max-h-36 overflow-y-auto border border-[#E5E7EB] rounded-md divide-y divide-[#E5E7EB]">
                {dataset.employees
                  .filter((e) => e.status === 'active')
                  .map((emp) => (
                    <label
                      key={emp.id}
                      className="flex items-center gap-2.5 px-3 py-2 text-xs cursor-pointer hover:bg-[#F8FAFC]"
                    >
                      <input
                        type="checkbox"
                        checked={assignedIds.includes(emp.id)}
                        onChange={() => toggleEmployee(emp.id)}
                        className="rounded border-[#CBD5E1] text-[#2563EB]"
                      />
                      <span className="font-medium text-[#111827]">{emp.full_name}</span>
                      <span className="font-mono text-[11px] text-[#64748B]">{emp.employee_code}</span>
                    </label>
                  ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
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
                {busy ? 'Saving...' : editing ? 'Save changes' : 'Create project'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title={deactivateTarget?.status === 'archived' ? 'Activate Project' : 'Deactivate Project'}
        description={
          deactivateTarget?.status === 'archived'
            ? `Reactivate ${deactivateTarget.project_code} — ${deactivateTarget.name}?`
            : `Deactivate ${deactivateTarget?.project_code} — ${deactivateTarget?.name}? It will be marked archived.`
        }
        confirmLabel={deactivateTarget?.status === 'archived' ? 'Activate' : 'Deactivate'}
        confirmVariant={deactivateTarget?.status === 'archived' ? 'primary' : 'danger'}
        loading={busy}
        onConfirm={confirmDeactivate}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
