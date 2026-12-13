import React from 'react';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Primitives';
import { cn } from '@/lib/cn';

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: 'teal' | 'emerald' | 'amber' | 'rose' | 'sky';
  loading?: boolean;
  compact?: boolean;
}

const ACCENT_CLASSES = {
  teal: 'bg-teal-500/10 text-teal-600 dark:text-teal-400',
  emerald: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  amber: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
  sky: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
};

export function KpiCard({
  title,
  value,
  subtitle,
  icon,
  accent = 'teal',
  loading,
  compact = false,
}: KpiCardProps) {
  return (
    <Card className={`h-full transition-colors hover:border-[var(--border-strong)] ${compact ? 'min-h-[132px] p-3' : 'p-4'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className={`font-medium text-[var(--text-muted)] ${compact ? 'min-h-8 text-[11px] leading-4' : 'text-xs'}`}>
            {title}
          </p>
          {loading ? (
            <Skeleton className={`mt-2 ${compact ? 'h-6 w-20' : 'h-7 w-24'}`} />
          ) : (
            <p className={`mt-1.5 font-semibold tracking-tight text-[var(--text-primary)] tabular-nums ${compact ? 'text-xl' : 'text-2xl'}`}>
              {value}
            </p>
          )}
          {compact ? (
            <p
              aria-hidden={!subtitle}
              className="mt-1 min-h-8 line-clamp-2 text-[10px] leading-4 text-[var(--text-muted)]"
            >
              {subtitle || ''}
            </p>
          ) : subtitle ? (
            <p className="mt-1 text-[10px] leading-4 text-[var(--text-muted)]">{subtitle}</p>
          ) : null}
        </div>
        <div className={cn('flex shrink-0 items-center justify-center rounded-lg', compact ? 'h-8 w-8' : 'h-9 w-9', ACCENT_CLASSES[accent])}>
          {icon}
        </div>
      </div>
    </Card>
  );
}
