import React, { useMemo, useState } from 'react';
import { CalendarOff, Plus, Check, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { dataService } from '../services/dataService';
import type { LeaveType } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/StatCard';
import { formatDisplayDate, getISTDateString } from '../utils/date';

export function LeavesPage() {
  const { session, dataset, refreshData } = useApp();
  const { showToast } = useToast();
  const isAdmin = session?.profile.role === 'admin';

  const [leaveType, setLeaveType] = useState<LeaveType>('Casual');
  const [startDate, setStartDate] = useState(() => getISTDateString());
  const [endDate, setEndDate] = useState(() => getISTDateString());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const empMap = useMemo(() => new Map(dataset.employees.map((e) => [e.id, e])), [dataset.employees]);

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setBusy(true);
    try {
      await dataService.submitLeaveRequest(session, {
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason,
      });
      setReason('');
      await refreshData();
      showToast('Leave request submitted.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to submit leave.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (leaveId: string, status: 'APPROVED' | 'REJECTED') => {
    if (!session) return;
    setBusy(true);
    try {
      await dataService.reviewLeaveRequest(session, leaveId, status);
      await refreshData();
      showToast(`Leave request ${status.toLowerCase()}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Leave Management</h1>
        <p className="text-sm text-slate-500">
          {isAdmin
            ? 'Review and approve employee leave requests.'
            : 'Apply for leave and track approval status.'}
        </p>
      </div>

      {!isAdmin && (
        <form
          onSubmit={handleSubmitLeave}
          className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900">Request Leave</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white"
              >
                <option value="Casual">Casual Leave</option>
                <option value="Sick">Sick Leave</option>
                <option value="Earned">Earned Leave</option>
                <option value="Unpaid">Unpaid Leave</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">End Date</label>
              <input
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reason *</label>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason for leave..."
              className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Submit Request
            </button>
          </div>
        </form>
      )}

      {dataset.leaveRequests.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title="No leave requests"
          description="No leave applications found."
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  {isAdmin && <th className="px-4 py-3">Employee</th>}
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dataset.leaveRequests.map((lv) => {
                  const emp = empMap.get(lv.employee_id);
                  return (
                    <tr key={lv.id} className="hover:bg-slate-50">
                      {isAdmin && (
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{emp?.full_name ?? '—'}</div>
                          <div className="text-xs text-slate-500">{emp?.employee_code}</div>
                        </td>
                      )}
                      <td className="px-4 py-3 font-medium text-slate-700">{lv.leave_type}</td>
                      <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                        {formatDisplayDate(lv.start_date)} – {formatDisplayDate(lv.end_date)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-xs">{lv.reason}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={lv.status} />
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {lv.status === 'PENDING' ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                onClick={() => handleReview(lv.id, 'APPROVED')}
                                disabled={busy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                              >
                                <Check className="w-3.5 h-3.5" /> Approve
                              </button>
                              <button
                                onClick={() => handleReview(lv.id, 'REJECTED')}
                                disabled={busy}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                              >
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Reviewed</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
