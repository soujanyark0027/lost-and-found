import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  PackageCheck,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { STATUS_DISPLAY_LABELS } from '../../../shared/constants.ts';

interface StatusIndicatorProps {
  status: string;
}

export function StatusIndicator({ status }: StatusIndicatorProps) {
  const label = STATUS_DISPLAY_LABELS[status] || status.replace(/_/g, ' ');

  let colorClass = 'text-slate-600';
  let Icon = Clock;

  switch (status) {
    case 'VERIFIED':
    case 'APPROVED':
    case 'ACTIVE':
      colorClass = 'text-emerald-700';
      Icon = CheckCircle2;
      break;
    case 'RETURNED':
      colorClass = 'text-emerald-800';
      Icon = PackageCheck;
      break;
    case 'MATCH_FOUND':
    case 'VERIFICATION_PENDING':
    case 'UNDER_ADMIN_REVIEW':
      colorClass = 'text-amber-700';
      Icon = FileSearch;
      break;
    case 'REJECTED':
    case 'SUSPENDED':
    case 'FLAGGED':
      colorClass = 'text-red-700';
      Icon = status === 'FLAGGED' ? ShieldAlert : XCircle;
      break;
    case 'EXPIRED':
    case 'CLOSED':
      colorClass = 'text-slate-500';
      Icon = AlertTriangle;
      break;
    default:
      colorClass = 'text-blue-700';
      Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${colorClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="whitespace-nowrap">{label}</span>
    </span>
  );
}
