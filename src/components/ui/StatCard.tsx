import React from 'react';
import type { LucideIcon } from 'lucide-react';

export function StatCard({
  title,
  value,
  subtitle,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: LucideIcon;
  accent?: 'blue' | 'green' | 'amber' | 'red' | 'slate';
}) {
  return (
    <div className="bg-white rounded-lg border border-[#E5E7EB] px-4 py-3.5 transition-colors hover:border-[#CBD5E1]">
      <p className="text-xs font-medium text-[#64748B]">{title}</p>
      <p className="mt-1.5 text-xl font-semibold text-[#111827] tracking-tight tabular-nums">
        {value}
      </p>
      {subtitle && <p className="mt-1 text-[11px] text-[#64748B]">{subtitle}</p>}
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-[#E5E7EB]/60 ${className}`} />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-4 bg-white rounded-lg border border-[#E5E7EB]">
      <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] flex items-center justify-center text-[#64748B] mb-3">
        <Icon className="w-4 h-4" />
      </div>
      <h4 className="text-sm font-medium text-[#111827]">{title}</h4>
      <p className="mt-1 text-xs text-[#64748B] max-w-sm">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
