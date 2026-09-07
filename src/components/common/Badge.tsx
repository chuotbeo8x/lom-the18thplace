import React from 'react';
import { getLocalizedStatus } from '../../locales/vi';

type BadgeVariant =
  // Operational
  | 'active'
  | 'maintenance'
  | 'unavailable'
  // Occupancy
  | 'vacant'
  | 'reserved'
  | 'occupied'
  // Housekeeping
  | 'clean'
  | 'dirty'
  | 'inspecting'
  // Booking Status
  | 'draft'
  | 'inquiry'
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'checked_out'
  | 'cancelled'
  | 'no_show'
  // Payment Status
  | 'unpaid'
  | 'partial'
  | 'paid'
  | 'refunded'
  // Priority
  | 'low'
  | 'normal'
  | 'high'
  | 'urgent'
  // Task/Issue Status
  | 'todo'
  | 'in_progress'
  | 'blocked'
  | 'completed'
  | 'reported'
  | 'triaged'
  | 'assigned'
  | 'resolved'
  | 'closed'
  | 'critical';

interface BadgeProps {
  status: BadgeVariant | string;
  label?: string;
  size?: 'sm' | 'md';
}

export const Badge: React.FC<BadgeProps> = ({ status, label, size = 'md' }) => {
  const normStatus = status.toLowerCase();

  let styles = 'bg-slate-100 text-slate-700 border-slate-200';

  switch (normStatus) {
    case 'active':
    case 'clean':
    case 'confirmed':
    case 'checked_in':
    case 'paid':
    case 'completed':
    case 'resolved':
      styles = 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
      break;
    case 'vacant':
      styles = 'bg-slate-50 text-slate-600 border-slate-200';
      break;
    case 'reserved':
    case 'pending':
    case 'inquiry':
    case 'partial':
    case 'in_progress':
    case 'triaged':
    case 'assigned':
      styles = 'bg-amber-50 text-amber-700 border-amber-200/80';
      break;
    case 'occupied':
      styles = 'bg-indigo-50 text-indigo-700 border-indigo-200/80';
      break;
    case 'dirty':
    case 'urgent':
    case 'critical':
    case 'high':
    case 'unpaid':
    case 'blocked':
    case 'reported':
      styles = 'bg-rose-50 text-rose-700 border-rose-200/80';
      break;
    case 'maintenance':
    case 'unavailable':
    case 'inspecting':
      styles = 'bg-purple-50 text-purple-700 border-purple-200/80';
      break;
    case 'checked_out':
    case 'closed':
    case 'cancelled':
    case 'refunded':
      styles = 'bg-gray-100 text-gray-600 border-gray-200';
      break;
  }

  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs font-medium';
  
  let displayLabel = label;
  if (!displayLabel) {
    displayLabel = getLocalizedStatus(status);
  } else if (label.includes(': ')) {
    const [prefix, keyVal] = label.split(': ');
    displayLabel = `${prefix}: ${getLocalizedStatus(keyVal)}`;
  }

  return (
    <span
      className={`inline-flex items-center gap-1 font-medium rounded-md border tracking-wide whitespace-nowrap ${padding} ${styles}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
      {displayLabel}
    </span>
  );
};

