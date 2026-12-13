import { useEffect } from 'react';
import { X, CheckCircle2, AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/hooks/useAuth';
import { dismissToast } from '@/store/realtimeSlice';

const toastStyles = {
  default: {
    Icon: Info,
    accent: 'bg-teal-500',
    iconColor: 'text-teal-700 dark:text-teal-300',
    iconBackground: 'bg-teal-50 dark:bg-teal-950/50',
  },
  success: {
    Icon: CheckCircle2,
    accent: 'bg-emerald-500',
    iconColor: 'text-emerald-700 dark:text-emerald-300',
    iconBackground: 'bg-emerald-50 dark:bg-emerald-950/50',
  },
  warning: {
    Icon: AlertTriangle,
    accent: 'bg-amber-500',
    iconColor: 'text-amber-700 dark:text-amber-300',
    iconBackground: 'bg-amber-50 dark:bg-amber-950/50',
  },
  error: {
    Icon: AlertCircle,
    accent: 'bg-rose-500',
    iconColor: 'text-rose-700 dark:text-rose-300',
    iconBackground: 'bg-rose-50 dark:bg-rose-950/50',
  },
};

export function ToastContainer() {
  const toasts = useAppSelector((s) => s.realtime.toasts);
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (toasts.length === 0) return;
    const timers = toasts.map((t) =>
      setTimeout(() => dispatch(dismissToast(t.id)), 4500)
    );
    return () => timers.forEach(clearTimeout);
  }, [toasts, dispatch]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed right-4 top-4 z-[80] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-3 no-print"
    >
      {toasts.map((toast) => {
        const style = toastStyles[toast.variant ?? 'default'];
        const Icon = style.Icon;
        return (
          <div
            key={toast.id}
            role={toast.variant === 'error' ? 'alert' : 'status'}
            className="animate-[toast-enter_220ms_cubic-bezier(0.16,1,0.3,1)] relative flex items-start gap-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 shadow-xl shadow-slate-950/10 ring-1 ring-black/5 dark:ring-white/5"
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${style.accent}`} />
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${style.iconBackground}`}
            >
              <Icon aria-hidden="true" className={`h-4 w-4 ${style.iconColor}`} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-5 text-[var(--text-primary)]">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dispatch(dismissToast(toast.id))}
              className="rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/40"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
            <span
              aria-hidden="true"
              className={`absolute bottom-0 left-0 h-0.5 origin-left ${style.accent} animate-[toast-progress_4500ms_linear_forwards]`}
            />
          </div>
        );
      })}
    </div>
  );
}
