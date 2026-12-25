import React, { useMemo, useState } from 'react';
import { Plus, Edit2, UserX, UserCheck, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { Employee } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { formatDisplayDate, getISTDateString } from '../utils/date';

export function EmployeesPage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [toggleTarget, setToggleTarget] = useState<Employee | null>(null);
  const [busy, setBusy] = useState(false);

  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [designation, setDesignation] = useState('Rebar Detailer');
  const [joiningDate, setJoiningDate] = useState(() => getISTDateString());
  const [shiftStart, setShiftStart] = useState('09:00');
  const [shiftEnd, setShiftEnd] = useState('18:00');
  const [password, setPassword] = useState('Employee@123');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.employees.filter(
      (e) =>
        !q ||
        e.full_name.toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.designation.toLowerCase().includes(q)
    );
  }, [dataset.employees, search]);

  const openCreate = () => {
    setEditing(null);
    setEmpCode(`RB-${101 + dataset.employees.length}`);
    setFullName('');
    setEmail('');
    setPhone('');
    setDesignation('Rebar Detailer');
    setJoiningDate(getISTDateString());
    setShiftStart('09:00');
    setShiftEnd('18:00');
    setPassword('Employee@123');
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setEmpCode(emp.employee_code);
    setFullName(emp.full_name);
    setEmail(emp.email);
    setPhone(emp.phone);
    setDesignation(emp.designation);
    setJoiningDate(emp.joining_date);
    setShiftStart(emp.shift_start_time.slice(0, 5));
    setShiftEnd(emp.shift_end_time.slice(0, 5));
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      if (editing) {
        await dataService.updateEmployee(session, editing.id, {
          full_name: fullName,
          phone,
          designation,
          joining_date: joiningDate,
          shift_start_time: `${shiftStart}:00`,
          shift_end_time: `${shiftEnd}:00`,
        });
        showToast('Employee updated.', 'success');
      } else {
        await dataService.createEmployee(session, {
          employee_code: empCode,
          full_name: fullName,
          email,
          phone,
          designation,
          joining_date: joiningDate,
          shift_start_time: `${shiftStart}:00`,
          shift_end_time: `${shiftEnd}:00`,
          password,
        });
        showToast('Employee added.', 'success');
      }
      await refreshData();
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save employee.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmToggleStatus = async () => {
    if (!session || !toggleTarget) return;
    setBusy(true);
    try {
      const nextStatus = toggleTarget.status === 'active' ? 'inactive' : 'active';
      await dataService.updateEmployee(session, toggleTarget.id, { status: nextStatus });
      await refreshData();
      showToast(`Employee ${nextStatus === 'active' ? 'activated' : 'deactivated'}.`, 'info');
      setToggleTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">Staff Directory</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Add new staff, update contact info, or pause an account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employees..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" /> Add employee
          </button>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((emp) => (
          <div key={emp.id} className="bg-white rounded-xl border border-[#E5E7EB] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#111827] truncate">
                  {emp.full_name}{' '}
                  <span className="font-mono text-[11px] font-normal text-[#2563EB]">
                    {emp.employee_code}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] truncate">{emp.designation}</div>
              </div>
              <StatusBadge status={emp.status} />
            </div>
            <div className="text-[11px] text-[#64748B] space-y-0.5">
              <div className="truncate">{emp.email}</div>
              <div>{emp.phone} • Shift {emp.shift_start_time.slice(0, 5)}–{emp.shift_end_time.slice(0, 5)}</div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E7EB]">
              <button
                onClick={() => openEdit(emp)}
                className="inline-flex items-center gap-1 px-3 min-h-[38px] rounded-md border border-[#E5E7EB] text-xs font-medium text-[#111827]"
              >
                <Edit2 className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                onClick={() => setToggleTarget(emp)}
                className={`inline-flex items-center gap-1 px-3 min-h-[38px] rounded-md border text-xs font-medium ${
                  emp.status === 'active'
                    ? 'border-[#FECACA] text-[#DC2626]'
                    : 'border-[#BBF7D0] text-[#16A34A]'
                }`}
              >
                {emp.status === 'active' ? 'Deactivate' : 'Activate'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-4 py-2.5">ID</th>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Designation</th>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5">Joined</th>
                <th className="px-4 py-2.5">Shift (IST)</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {filtered.map((emp) => (
                <tr key={emp.id} className="hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-4 py-3 font-mono text-[11px] font-medium text-[#2563EB]">
                    {emp.employee_code}
                  </td>
                  <td className="px-4 py-3 font-medium text-[#111827]">{emp.full_name}</td>
                  <td className="px-4 py-3 text-[#64748B]">{emp.designation}</td>
                  <td className="px-4 py-3">
                    <div className="text-[#111827]">{emp.email}</div>
                    <div className="text-[11px] text-[#64748B]">{emp.phone}</div>
                  </td>
                  <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                    {formatDisplayDate(emp.joining_date)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#64748B]">
                    {emp.shift_start_time.slice(0, 5)}–{emp.shift_end_time.slice(0, 5)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={emp.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => openEdit(emp)}
                        className="p-1.5 rounded border border-[#E5E7EB] text-[#64748B] hover:text-[#111827] hover:bg-white"
                        title="Edit"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setToggleTarget(emp)}
                        className={`p-1.5 rounded border ${
                          emp.status === 'active'
                            ? 'border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]'
                            : 'border-[#BBF7D0] text-[#16A34A] hover:bg-[#F0FDF4]'
                        }`}
                        title={emp.status === 'active' ? 'Deactivate' : 'Activate'}
                      >
                        {emp.status === 'active' ? (
                          <UserX className="w-3.5 h-3.5" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/30 backdrop-blur-[1px] p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-lg border border-[#E5E7EB] shadow-xl max-w-lg w-full p-5 space-y-3.5 max-h-[90vh] overflow-y-auto animate-page-in"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111827]">
                {editing ? 'Edit Employee' : 'Add Employee'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-4 h-4 text-[#64748B]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Staff ID *</label>
                <input
                  required
                  disabled={Boolean(editing)}
                  value={empCode}
                  onChange={(e) => setEmpCode(e.target.value)}
                  placeholder="e.g. RB-105"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px] disabled:bg-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Joined On *</label>
                <input
                  type="date"
                  required
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#111827] mb-1">Full Name *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Rahul Verma"
                className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Work Email *</label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editing)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px] disabled:bg-[#F8FAFC]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Phone Number *</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98..."
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Work Start (IST)</label>
                <input
                  type="time"
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Work End (IST)</label>
                <input
                  type="time"
                  value={shiftEnd}
                  onChange={(e) => setShiftEnd(e.target.value)}
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Job Role *</label>
                <input
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Rebar Detailer"
                  className="w-full text-xs border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            </div>

            {!editing && (
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Login Password *</label>
                <input
                  type="text"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full text-xs font-mono border border-[#E5E7EB] rounded-lg px-3 min-h-[40px]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-[#111827] border border-[#E5E7EB] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md disabled:opacity-50"
              >
                {busy ? 'Saving...' : editing ? 'Save changes' : 'Create'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.status === 'active' ? 'Deactivate Employee' : 'Activate Employee'}
        description={
          toggleTarget?.status === 'active'
            ? `Deactivate ${toggleTarget.full_name} (${toggleTarget.employee_code})? They will no longer be able to sign in.`
            : `Reactivate ${toggleTarget?.full_name} (${toggleTarget?.employee_code})?`
        }
        confirmLabel={toggleTarget?.status === 'active' ? 'Deactivate' : 'Activate'}
        confirmVariant={toggleTarget?.status === 'active' ? 'danger' : 'primary'}
        loading={busy}
        onConfirm={confirmToggleStatus}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
