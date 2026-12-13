import { Badge } from '@/components/ui/Primitives';

const STATUS_MAP: Record<string, { variant: 'success' | 'warning' | 'danger' | 'info' | 'teal' | 'neutral'; dot?: string }> = {
  Online: { variant: 'success', dot: 'bg-emerald-500' },
  Active: { variant: 'success', dot: 'bg-emerald-500' },
  Available: { variant: 'teal', dot: 'bg-teal-500' },
  Completed: { variant: 'success' },
  Paid: { variant: 'success' },
  Captured: { variant: 'success' },
  Charging: { variant: 'info', dot: 'bg-sky-500 animate-pulse' },
  Preparing: { variant: 'info', dot: 'bg-sky-400' },
  Confirmed: { variant: 'teal' },
  Reserved: { variant: 'warning' },
  Suspended: { variant: 'warning' },
  Maintenance: { variant: 'warning' },
  InProgress: { variant: 'info' },
  Dispatched: { variant: 'info' },
  Scheduled: { variant: 'neutral' },
  Pending: { variant: 'warning' },
  Issued: { variant: 'info' },
  Offline: { variant: 'neutral', dot: 'bg-slate-400' },
  Unavailable: { variant: 'neutral' },
  Inactive: { variant: 'neutral' },
  Expired: { variant: 'neutral' },
  Cancelled: { variant: 'neutral' },
  Faulted: { variant: 'danger', dot: 'bg-rose-500' },
  Failed: { variant: 'danger' },
  Overdue: { variant: 'danger' },
  Critical: { variant: 'danger' },
  High: { variant: 'warning' },
  Medium: { variant: 'info' },
  Low: { variant: 'neutral' },
  Refunded: { variant: 'warning' },
  PartiallyRefunded: { variant: 'warning' },
};

export function StatusBadge({ status }: { status?: string | null }) {
  const label = status || 'Unknown';
  const cfg = STATUS_MAP[label] || { variant: 'neutral' as const };
  return (
    <Badge variant={cfg.variant}>
      {cfg.dot && <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />}
      {label}
    </Badge>
  );
}
