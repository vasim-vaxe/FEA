import React, { useMemo, useState } from 'react';
import { Check, X, Plus, Search, Camera, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useToast } from '../contexts/ToastContext';
import { isFirebaseConfigured } from '../lib/firebase';
import { dataService } from '../services/dataService';
import type { LeaveType } from '../types/database';
import { StatusBadge } from '../components/ui/StatusBadge';
import { formatDisplayDate, formatISTDateTime, getISTDateString } from '../utils/date';

type SettingsTab = 'workspace' | 'leaves' | 'audit';

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas not supported'));
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function SettingsPage() {
  const { session, dataset, refreshData, updateAvatar } = useApp();
  const { showToast } = useToast();
  const isAdmin = session?.profile.role === 'admin';

  const [tab, setTab] = useState<SettingsTab>('workspace');
  const [leaveType, setLeaveType] = useState<LeaveType>('Casual');
  const [startDate, setStartDate] = useState(() => getISTDateString());
  const [endDate, setEndDate] = useState(() => getISTDateString());
  const [reason, setReason] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [busy, setBusy] = useState(false);

  const empMap = useMemo(() => new Map(dataset.employees.map((e) => [e.id, e])), [dataset.employees]);

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return dataset.auditLogs.filter(
      (log) =>
        !q ||
        log.actor_name.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        JSON.stringify(log.details).toLowerCase().includes(q)
    );
  }, [dataset.auditLogs, auditSearch]);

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

  const handleReviewLeave = async (leaveId: string, status: 'APPROVED' | 'REJECTED') => {
    if (!session) return;
    setBusy(true);
    try {
      await dataService.reviewLeaveRequest(session, leaveId, status);
      await refreshData();
      showToast(`Leave ${status.toLowerCase()}.`, 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Review failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#111827] tracking-[-0.02em]">Settings &amp; Leave</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Apply for or approve leave, view activity history, and check your account.
        </p>
      </div>

      {/* Tabs */}
      <div className="border-b border-[#E5E7EB] flex items-center gap-6 text-xs font-medium">
        <button
          onClick={() => setTab('workspace')}
          className={`pb-2.5 border-b-2 transition-colors ${
            tab === 'workspace'
              ? 'border-[#111827] text-[#111827]'
              : 'border-transparent text-[#64748B] hover:text-[#111827]'
          }`}
        >
          My Account
        </button>
        <button
          onClick={() => setTab('leaves')}
          className={`pb-2.5 border-b-2 transition-colors ${
            tab === 'leaves'
              ? 'border-[#111827] text-[#111827]'
              : 'border-transparent text-[#64748B] hover:text-[#111827]'
          }`}
        >
          Leave Requests
        </button>
        {isAdmin && (
          <button
            onClick={() => setTab('audit')}
            className={`pb-2.5 border-b-2 transition-colors ${
              tab === 'audit'
                ? 'border-[#111827] text-[#111827]'
                : 'border-transparent text-[#64748B] hover:text-[#111827]'
            }`}
          >
            Activity History
          </button>
        )}
      </div>

      {tab === 'leaves' && (
        <div className="space-y-5">
          {!isAdmin && (
            <form
              onSubmit={handleSubmitLeave}
              className="bg-white rounded-lg border border-[#E5E7EB] p-5 space-y-3.5"
            >
              <h2 className="text-sm font-semibold text-[#111827]">Request leave</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#111827] mb-1">Type</label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                    className="w-full text-xs bg-white border border-[#E5E7EB] rounded-md px-2.5 py-2"
                  >
                    <option value="Casual">Casual</option>
                    <option value="Sick">Sick</option>
                    <option value="Earned">Earned</option>
                    <option value="Unpaid">Unpaid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111827] mb-1">Start date</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full text-xs border border-[#E5E7EB] rounded-md px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#111827] mb-1">End date</label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full text-xs border border-[#E5E7EB] rounded-md px-2.5 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#111827] mb-1">Reason *</label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason for leave..."
                  className="w-full text-xs border border-[#E5E7EB] rounded-md px-2.5 py-2"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Submit request
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                  <tr>
                    {isAdmin && <th className="px-4 py-2.5">Employee</th>}
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">Dates</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Status</th>
                    {isAdmin && <th className="px-4 py-2.5 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {dataset.leaveRequests.map((lv) => {
                    const emp = empMap.get(lv.employee_id);
                    return (
                      <tr key={lv.id} className="hover:bg-[#F8FAFC]">
                        {isAdmin && (
                          <td className="px-4 py-3 font-medium text-[#111827]">
                            {emp?.full_name ?? '—'}{' '}
                            <span className="font-mono text-[11px] text-[#64748B]">
                              {emp?.employee_code}
                            </span>
                          </td>
                        )}
                        <td className="px-4 py-3 text-[#111827]">{lv.leave_type}</td>
                        <td className="px-4 py-3 text-[#64748B] whitespace-nowrap">
                          {formatDisplayDate(lv.start_date)} – {formatDisplayDate(lv.end_date)}
                        </td>
                        <td className="px-4 py-3 text-[#64748B]">{lv.reason}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={lv.status} />
                        </td>
                        {isAdmin && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {lv.status === 'PENDING' ? (
                              <div className="inline-flex gap-1">
                                <button
                                  onClick={() => handleReviewLeave(lv.id, 'APPROVED')}
                                  disabled={busy}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#16A34A] text-white text-[11px] font-medium"
                                >
                                  <Check className="w-3 h-3" /> Approve
                                </button>
                                <button
                                  onClick={() => handleReviewLeave(lv.id, 'REJECTED')}
                                  disabled={busy}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] text-[11px] font-medium"
                                >
                                  <X className="w-3 h-3" /> Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-[#64748B]">Reviewed</span>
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
        </div>
      )}

      {tab === 'audit' && isAdmin && (
        <div className="space-y-4">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter audit logs..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-md"
            />
          </div>

          <div className="bg-white rounded-lg border border-[#E5E7EB] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E5E7EB] text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
                  <tr>
                    <th className="px-4 py-2.5">Timestamp (IST)</th>
                    <th className="px-4 py-2.5">Actor</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 text-[11px] text-[#64748B] whitespace-nowrap">
                        {formatISTDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#111827]">{log.actor_name}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#2563EB]">{log.action}</td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#64748B] max-w-md truncate">
                        {JSON.stringify(log.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'workspace' && (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 max-w-xl space-y-5 text-xs">
          {/* Profile Photo Uploader */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-[#E5E7EB]">
            {session?.profile.avatar_url ? (
              <img
                src={session.profile.avatar_url}
                alt={session.profile.full_name}
                className="w-16 h-16 rounded-full object-cover border border-[#E5E7EB] shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-[#111827] text-white text-base font-semibold flex items-center justify-center shrink-0">
                {session?.profile.full_name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}

            <div className="space-y-2">
              <div>
                <div className="text-sm font-semibold text-[#111827]">Profile Photo</div>
                <p className="text-[11px] text-[#64748B]">
                  Shown on your profile and the Team Leaderboard.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg bg-[#111827] hover:bg-black text-white text-xs font-medium cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{session?.profile.avatar_url ? 'Change Photo' : 'Upload Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setBusy(true);
                      try {
                        const dataUrl = await resizeImageToDataUrl(file, 256);
                        await updateAvatar(dataUrl);
                        showToast('Profile photo updated!', 'success');
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Failed to upload photo.',
                          'error'
                        );
                      } finally {
                        setBusy(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>

                {session?.profile.avatar_url && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await updateAvatar(null);
                        showToast('Profile photo removed.', 'info');
                      } catch (err) {
                        showToast(
                          err instanceof Error ? err.message : 'Failed to remove photo.',
                          'error'
                        );
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-lg border border-[#E5E7EB] bg-white hover:bg-[#FEF2F2] text-[#DC2626] text-xs font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#64748B]">Signed in as</span>
              <span className="font-medium text-[#111827]">{session?.profile.full_name}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#64748B]">Email</span>
              <span className="text-[#111827]">{session?.profile.email}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#64748B]">Role</span>
              <span className="font-mono uppercase text-[#111827]">{session?.profile.role}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#E5E7EB]">
              <span className="text-[#64748B]">Company Timezone</span>
              <span className="font-mono text-[#111827]">Asia/Kolkata (IST)</span>
            </div>
            <div className="flex justify-between py-2">
              <span className="text-[#64748B]">Backend Mode</span>
              <span className="font-medium text-[#111827]">
                {isFirebaseConfigured ? 'Firebase Auth & Cloud Firestore (Connected)' : 'Demo Mode (Local Storage)'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
