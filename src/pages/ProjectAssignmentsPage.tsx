import React, { useMemo, useState } from 'react';
import { UserPlus, Trash2, FolderKanban, Users, Plus } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import { StatusBadge } from '../components/ui/StatusBadge';

export function ProjectAssignmentsPage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'by_project' | 'by_employee'>('by_project');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    () => dataset.projects[0]?.id ?? ''
  );
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    () => dataset.employees[0]?.id ?? ''
  );
  const [busy, setBusy] = useState(false);

  const activeEmployees = useMemo(
    () => dataset.employees.filter((e) => e.status === 'active'),
    [dataset.employees]
  );

  const assignedSetForProject = useMemo(() => {
    return new Set(
      dataset.employeeProjects
        .filter((ep) => ep.project_id === selectedProjectId && ep.is_active)
        .map((ep) => ep.employee_id)
    );
  }, [dataset.employeeProjects, selectedProjectId]);

  const assignedSetForEmployee = useMemo(() => {
    return new Set(
      dataset.employeeProjects
        .filter((ep) => ep.employee_id === selectedEmployeeId && ep.is_active)
        .map((ep) => ep.project_id)
    );
  }, [dataset.employeeProjects, selectedEmployeeId]);

  const handleAssign = async (empId: string, projId: string) => {
    if (!session) return;
    setBusy(true);
    try {
      await dataService.assignEmployeeToProject(session, empId, projId);
      await refreshData();
      showToast('Employee assigned to project.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assignment failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (empId: string, projId: string) => {
    if (!session) return;
    setBusy(true);
    try {
      await dataService.removeEmployeeFromProject(session, empId, projId);
      await refreshData();
      showToast('Employee removed from project.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Removal failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em] flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-[#2563EB]" /> Assign Staff to Projects
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {mode === 'by_project'
              ? 'Step 1: Pick a project on the left. Step 2: Click Assign or Remove for any staff member.'
              : 'Step 1: Pick a staff member on the left. Step 2: Choose which projects they can work on.'}
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#E5E7EB] bg-white p-0.5">
          <button
            onClick={() => setMode('by_project')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              mode === 'by_project' ? 'bg-[#111827] text-white' : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            <FolderKanban className="w-3.5 h-3.5" /> By Project
          </button>
          <button
            onClick={() => setMode('by_employee')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              mode === 'by_employee' ? 'bg-[#111827] text-white' : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> By Employee
          </button>
        </div>
      </div>

      {mode === 'by_project' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Project Selector */}
          <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] text-xs font-semibold text-[#111827]">
              Select Project
            </div>
            <div className="divide-y divide-[#E5E7EB] max-h-[460px] overflow-y-auto">
              {dataset.projects.map((p) => {
                const count = dataset.employeeProjects.filter(
                  (ep) => ep.project_id === p.id && ep.is_active
                ).length;
                const active = selectedProjectId === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedProjectId(p.id)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active ? 'bg-[#EFF6FF] border-l-2 border-l-[#2563EB]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#2563EB]">
                        {p.project_code}
                      </span>
                      <span className="text-[11px] text-[#64748B]">{count} assigned</span>
                    </div>
                    <div className="text-xs font-semibold text-[#111827] mt-0.5 truncate">
                      {p.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Employee Assignment List */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827]">
                Employees ({assignedSetForProject.size} assigned)
              </span>
            </div>
            <div className="divide-y divide-[#E5E7EB]">
              {activeEmployees.map((emp) => {
                const isAssigned = assignedSetForProject.has(emp.id);
                return (
                  <div
                    key={emp.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111827]">
                        {emp.full_name}{' '}
                        <span className="font-mono text-[11px] font-normal text-[#64748B]">
                          {emp.employee_code}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#64748B]">{emp.designation}</div>
                    </div>

                    {isAssigned ? (
                      <button
                        disabled={busy}
                        onClick={() => handleRemove(emp.id, selectedProjectId)}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-medium hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() => handleAssign(emp.id, selectedProjectId)}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-md bg-[#2563EB] text-white text-xs font-medium hover:bg-[#1D4ED8] disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> Assign
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Employee Selector */}
          <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] text-xs font-semibold text-[#111827]">
              Select Employee
            </div>
            <div className="divide-y divide-[#E5E7EB] max-h-[460px] overflow-y-auto">
              {activeEmployees.map((emp) => {
                const count = dataset.employeeProjects.filter(
                  (ep) => ep.employee_id === emp.id && ep.is_active
                ).length;
                const active = selectedEmployeeId === emp.id;
                return (
                  <button
                    key={emp.id}
                    onClick={() => setSelectedEmployeeId(emp.id)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active ? 'bg-[#EFF6FF] border-l-2 border-l-[#2563EB]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#2563EB]">
                        {emp.employee_code}
                      </span>
                      <span className="text-[11px] text-[#64748B]">{count} projects</span>
                    </div>
                    <div className="text-xs font-semibold text-[#111827] mt-0.5 truncate">
                      {emp.full_name}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Project Assignment List */}
          <div className="lg:col-span-2 bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5E7EB] bg-[#F8FAFC] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111827]">
                Projects ({assignedSetForEmployee.size} assigned)
              </span>
            </div>
            <div className="divide-y divide-[#E5E7EB]">
              {dataset.projects.map((proj) => {
                const isAssigned = assignedSetForEmployee.has(proj.id);
                return (
                  <div
                    key={proj.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-medium text-[#2563EB]">
                          {proj.project_code}
                        </span>
                        <StatusBadge status={proj.status} />
                      </div>
                      <div className="text-xs font-semibold text-[#111827] truncate mt-0.5">
                        {proj.name}
                      </div>
                    </div>

                    {isAssigned ? (
                      <button
                        disabled={busy}
                        onClick={() => handleRemove(selectedEmployeeId, proj.id)}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-md border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-xs font-medium hover:bg-[#FEE2E2] disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    ) : (
                      <button
                        disabled={busy}
                        onClick={() => handleAssign(selectedEmployeeId, proj.id)}
                        className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-md bg-[#2563EB] text-white text-xs font-medium hover:bg-[#1D4ED8] disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" /> Assign
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
