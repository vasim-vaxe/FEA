import React from 'react';
import type { LeaveStatus, ProductionStatus, ProjectStatus, AccountStatus } from '../../types/database';

type BadgeVariant = ProductionStatus | LeaveStatus | ProjectStatus | AccountStatus | 'LATE' | 'ON_TIME' | 'EARLY';

const DOT_COLORS: Record<string, string> = {
  APPROVED: 'bg-[#16A34A]',
  active: 'bg-[#16A34A]',
  ON_TIME: 'bg-[#16A34A]',
  completed: 'bg-[#2563EB]',
  PENDING: 'bg-[#D97706]',
  on_hold: 'bg-[#D97706]',
  LATE: 'bg-[#D97706]',
  EARLY: 'bg-[#D97706]',
  REJECTED: 'bg-[#DC2626]',
  inactive: 'bg-[#64748B]',
  archived: 'bg-[#64748B]',
};

const TEXT_STYLES: Record<string, string> = {
  APPROVED: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
  active: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
  ON_TIME: 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]',
  completed: 'text-[#1D4ED8] bg-[#EFF6FF] border-[#BFDBFE]',
  PENDING: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
  on_hold: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
  LATE: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
  EARLY: 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]',
  REJECTED: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]',
  inactive: 'text-[#475569] bg-[#F8FAFC] border-[#E5E7EB]',
  archived: 'text-[#475569] bg-[#F8FAFC] border-[#E5E7EB]',
};

const LABELS: Record<string, string> = {
  APPROVED: 'Approved',
  PENDING: 'Pending',
  REJECTED: 'Rejected',
  active: 'Active',
  inactive: 'Inactive',
  on_hold: 'On hold',
  completed: 'Completed',
  archived: 'Archived',
  LATE: 'Late',
  ON_TIME: 'On time',
  EARLY: 'Early out',
};

export function StatusBadge({ status, label }: { status: BadgeVariant; label?: string }) {
  const dot = DOT_COLORS[status] ?? 'bg-[#64748B]';
  const cls = TEXT_STYLES[status] ?? 'text-[#475569] bg-[#F8FAFC] border-[#E5E7EB]';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border ${cls}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span>{label ?? LABELS[status] ?? status}</span>
    </span>
  );
}
