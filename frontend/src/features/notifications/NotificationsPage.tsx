import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, ExternalLink, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { operationsService } from '@/services/apiServices';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { useAppSelector } from '@/hooks/useAuth';
import { formatUtcDate } from '@/lib/formatters';
import { EmptyState, PageHeader, Pagination, TableSkeleton } from '@/components/common/CommonBlocks';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import type { NotificationItem } from '@/types';

const severityStyles: Record<NotificationItem['severity'], string> = {
  info: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300',
  warning: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300',
  error: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300',
};

function internalLink(link?: string) {
  return link?.startsWith('/') && !link.startsWith('//') ? link : null;
}

export function NotificationsPage() {
  const timezone = useAppSelector((state) => state.ui.timezone);
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(20);
  const [search, setSearch] = useState('');
  const [readFilter, setReadFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const debouncedSearch = useDebounce(search);
  const queryKey = ['notifications', { page, limit, search: debouncedSearch, readFilter, severityFilter }];

  const notificationsQuery = useQuery({
    queryKey,
    queryFn: () => operationsService.listNotifications({
      page,
      limit,
      search: debouncedSearch || undefined,
      isRead: readFilter || undefined,
      severity: severityFilter || undefined,
    }),
    refetchInterval: 60_000,
  });

  const markReadMutation = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      operationsService.markNotificationRead(id, isRead),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markAllReadMutation = useMutation({
    mutationFn: () => operationsService.markNotificationRead('all', true),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const actionError = markReadMutation.error || markAllReadMutation.error;
  const notifications: NotificationItem[] = notificationsQuery.data?.data || [];
  const unreadCount = notificationsQuery.data?.meta?.unreadCount ?? 0;
  const meta = notificationsQuery.data?.meta;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notification Center"
        description="Review charger faults, session events, billing alerts, and maintenance updates."
        actions={
          <Button
            variant="outline"
            onClick={() => markAllReadMutation.mutate()}
            disabled={unreadCount === 0 || markAllReadMutation.isPending}
          >
            <CheckCheck className="h-4 w-4" />
            {markAllReadMutation.isPending ? 'Updating…' : `Mark all read${unreadCount ? ` (${unreadCount})` : ''}`}
          </Button>
        }
      />

      <section
        aria-label="Notification filters"
        className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-8 h-4 w-4 text-[var(--text-muted)]" />
          <Input
            label="Search notifications"
            name="notification-search"
            placeholder="Search title or message"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              resetPage();
            }}
            className="pl-9"
          />
        </div>
        <Select
          label="Read status"
          name="notification-read-filter"
          value={readFilter}
          onChange={(event) => {
            setReadFilter(event.target.value);
            resetPage();
          }}
        >
          <option value="">All notifications</option>
          <option value="false">Unread</option>
          <option value="true">Read</option>
        </Select>
        <Select
          label="Severity"
          name="notification-severity-filter"
          value={severityFilter}
          onChange={(event) => {
            setSeverityFilter(event.target.value);
            resetPage();
          }}
        >
          <option value="">All severities</option>
          <option value="error">Critical</option>
          <option value="warning">Warning</option>
          <option value="info">Information</option>
          <option value="success">Success</option>
        </Select>
      </section>

      {actionError && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
          {(actionError as Error).message}
        </p>
      )}

      <Card className="overflow-hidden">
        {notificationsQuery.isLoading ? (
          <TableSkeleton cols={4} />
        ) : notificationsQuery.isError ? (
          <div className="p-5">
            <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
              {(notificationsQuery.error as Error).message}
            </p>
            <Button className="mt-3" variant="outline" onClick={() => notificationsQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No notifications found"
              description="Try changing the filters, or check back when new activity arrives."
            />
          </div>
        ) : (
          <>
            <ul className="divide-y divide-[var(--border-subtle)]">
              {notifications.map((notification) => {
                const link = internalLink(notification.link);
                return (
                  <li
                    key={notification._id}
                    className={`grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5 ${
                      notification.isRead ? '' : 'bg-teal-500/[0.035]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${severityStyles[notification.severity]}`}>
                          {notification.severity === 'error' ? 'Critical' : notification.severity}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">{notification.type}</span>
                        {!notification.isRead && (
                          <span className="h-1.5 w-1.5 rounded-full bg-teal-600" aria-label="Unread" />
                        )}
                      </div>
                      <h2 className="mt-1.5 text-sm font-semibold text-[var(--text-primary)]">{notification.title}</h2>
                      <p className="mt-0.5 text-sm text-[var(--text-secondary)]">{notification.message}</p>
                      <time
                        className="mt-1.5 block text-xs text-[var(--text-muted)]"
                        dateTime={notification.createdAt}
                      >
                        {formatUtcDate(notification.createdAt, timezone, true)}
                      </time>
                    </div>
                    <div className="flex items-center gap-3 sm:justify-end">
                      {link && (
                        <Link
                          to={link}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 dark:text-teal-300"
                        >
                          View details <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => markReadMutation.mutate({
                          id: notification._id,
                          isRead: !notification.isRead,
                        })}
                        disabled={markReadMutation.isPending}
                      >
                        Mark {notification.isRead ? 'unread' : 'read'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Pagination meta={meta} onPageChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
