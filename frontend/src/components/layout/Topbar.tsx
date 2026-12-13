import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, LogOut, Menu, Moon, Radio, Sun, Building2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppDispatch, useAppSelector, useAuth } from '@/hooks/useAuth';
import { logout, setActiveTenantId } from '@/store/authSlice';
import { setMobileNavOpen, toggleTheme } from '@/store/uiSlice';
import { authService, dashboardService, operationsService } from '@/services/apiServices';
import { Select } from '@/components/ui/Input';
import { formatUtcDate } from '@/lib/formatters';
import { GlobalSearch } from '@/components/layout/GlobalSearch';
import type { NotificationItem } from '@/types';

export function Topbar() {
  const { user, activeTenantId, can } = useAuth();
  const theme = useAppSelector((s) => s.ui.theme);
  const timezone = useAppSelector((s) => s.ui.timezone);
  const socketConnected = useAppSelector((s) => s.realtime.socketConnected);
  const socketBackendConfirmed = useAppSelector((s) => s.realtime.socketBackendConfirmed);
  const socketError = useAppSelector((s) => s.realtime.socketError);
  const mobileNavOpen = useAppSelector((s) => s.ui.mobileNavOpen);
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [notifOpen, setNotifOpen] = useState(false);
  const [streamOpen, setStreamOpen] = useState(false);

  const streamHealthQuery = useQuery({
    queryKey: ['dashboard', 'stream-health', activeTenantId],
    queryFn: () => dashboardService.getOverview(),
    enabled: Boolean(user && can('dashboard:view')),
    refetchInterval: 30_000,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'summary', activeTenantId],
    queryFn: () => operationsService.listNotifications({ page: 1, limit: 8 }),
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });
  const notifications: NotificationItem[] = notificationsQuery.data?.data || [];

  const { data: organizations = [] } = useQuery({
    queryKey: ['organizations'],
    queryFn: operationsService.listOrganizations,
    enabled: user?.role === 'Super Admin',
  });

  const unreadCount = notificationsQuery.data?.meta?.unreadCount ?? 0;

  const notificationReadMutation = useMutation({
    mutationFn: ({ id, isRead }: { id: string; isRead: boolean }) =>
      operationsService.markNotificationRead(id, isRead),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const handleMarkAllRead = () => notificationReadMutation.mutate({ id: 'all', isRead: true });

  const severityClass: Record<string, string> = {
    info: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
    warning: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    error: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    success: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  };

  const handleTenantSwitch = (orgId: string) => {
    dispatch(setActiveTenantId(orgId || null));
    queryClient.invalidateQueries();
  };

  const handleLogout = async () => {
    try {
      await authService.logout();
    } catch (error) {
      console.error('Failed to revoke the server session during logout:', error);
    } finally {
      dispatch(logout());
      navigate('/login');
    }
  };

  return (
    <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4 lg:px-6 no-print">
      <div className="flex items-center gap-3">
        <button
          id="mobile-navigation-trigger"
          type="button"
          onClick={() => dispatch(setMobileNavOpen(true))}
          aria-expanded={mobileNavOpen}
          aria-haspopup="dialog"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] lg:hidden cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setStreamOpen((open) => !open)}
            aria-expanded={streamOpen}
            aria-label={`Real-time stream: ${socketBackendConfirmed ? 'connected and live' : socketConnected ? 'connecting' : 'disconnected'}`}
            className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600"
          >
            <Radio className={`h-3.5 w-3.5 ${socketBackendConfirmed ? 'animate-pulse text-emerald-500' : socketConnected ? 'text-amber-500' : 'text-rose-500'}`} />
            <span className="text-[var(--text-secondary)]">
              {socketBackendConfirmed ? 'Connected · Live' : socketConnected ? 'Connecting' : 'Disconnected'}
            </span>
          </button>
          {streamOpen && (
            <div className="surface-card absolute left-0 z-50 mt-2 w-80 rounded-xl border border-[var(--border-subtle)] p-4 shadow-xl">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-semibold text-[var(--text-primary)]">Live monitoring</p>
                <span className={`text-[10px] font-semibold ${socketBackendConfirmed ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {socketBackendConfirmed ? 'Backend confirmed' : 'Not confirmed'}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <dt className="text-[var(--text-muted)]">Last charger heartbeat</dt>
                <dd className="text-right text-[var(--text-primary)]">
                  {formatUtcDate(streamHealthQuery.data?.monitoring?.lastHeartbeatAt, timezone, true)}
                </dd>
                <dt className="text-[var(--text-muted)]">Online chargers</dt>
                <dd className="text-right text-[var(--text-primary)]">
                  {streamHealthQuery.data?.monitoring?.onlineChargers ?? '—'}
                </dd>
                <dt className="text-[var(--text-muted)]">Last data sync</dt>
                <dd className="text-right text-[var(--text-primary)]">
                  {formatUtcDate(streamHealthQuery.data?.monitoring?.synchronizedAt, timezone, true)}
                </dd>
              </dl>
              {streamHealthQuery.data?.monitoring?.isStale && (
                <p role="status" className="mt-3 rounded-md bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">
                  Charger data is stale. No recent heartbeat was received.
                </p>
              )}
              {(socketError || streamHealthQuery.isError) && (
                <p role="alert" className="mt-3 rounded-md bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
                  {socketError || (streamHealthQuery.error as Error)?.message}
                </p>
              )}
              {!streamHealthQuery.data && streamHealthQuery.isLoading && (
                <p className="mt-3 text-[11px] text-[var(--text-muted)]">Waiting for backend status…</p>
              )}
            </div>
          )}
        </div>

        {user?.role === 'Super Admin' && organizations.length > 0 && (
          <div className="hidden w-72 max-w-[35vw] min-w-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 md:flex">
            <Building2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <div className="min-w-0 flex-1">
              <Select
                value={activeTenantId || user.organizationId}
                onChange={(e) => handleTenantSwitch(e.target.value)}
                className="h-7 border-0 bg-transparent px-1 pr-6 text-xs font-medium shadow-none hover:border-transparent focus-visible:ring-0"
                aria-label="Switch active tenant"
              >
                {organizations.map((org: any) => (
                  <option key={org._id} value={org._id}>
                    {org.name} ({org.code})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <GlobalSearch />
        <span className="hidden xl:inline-block text-[11px] font-mono text-[var(--text-muted)] mr-1">
          TZ: {timezone}
        </span>

        <button
          type="button"
          onClick={() => dispatch(toggleTheme())}
          aria-label="Toggle dark/light theme"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            aria-controls="topbar-notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div id="topbar-notifications" className="surface-card absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl shadow-xl">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    disabled={notificationReadMutation.isPending}
                    className="text-[11px] font-medium text-teal-600 hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {notificationsQuery.isError ? (
                  <p role="alert" className="p-4 text-center text-xs text-rose-600">
                    {(notificationsQuery.error as Error).message}
                  </p>
                ) : notificationsQuery.isLoading ? (
                  <p className="p-4 text-center text-xs text-[var(--text-muted)]">Loading notifications…</p>
                ) : notifications.length === 0 ? (
                  <p className="p-4 text-center text-xs text-[var(--text-muted)]">
                    No notifications yet
                  </p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n._id}
                      className={`px-4 py-2.5 text-xs ${
                        !n.isRead ? 'bg-teal-500/5' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-[var(--text-primary)]">{n.title}</p>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${severityClass[n.severity] || severityClass.info}`}>
                          {n.severity || 'info'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{n.message}</p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-[10px] text-[var(--text-muted)]">
                          {formatUtcDate(n.createdAt, timezone)}
                          <span className="ml-1.5">{n.isRead ? 'Read' : 'Unread'}</span>
                        </p>
                        <button
                          type="button"
                          disabled={notificationReadMutation.isPending}
                          onClick={() => notificationReadMutation.mutate({ id: n._id, isRead: !n.isRead })}
                          className="text-[10px] font-medium text-teal-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 disabled:opacity-50 dark:text-teal-300"
                        >
                          Mark {n.isRead ? 'unread' : 'read'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setNotifOpen(false);
                  navigate('/notifications');
                }}
                className="w-full border-t border-[var(--border-subtle)] px-4 py-2.5 text-left text-xs font-semibold text-teal-700 hover:bg-[var(--bg-elevated)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-700 dark:text-teal-300"
              >
                View all notifications
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2.5 border-l border-[var(--border-subtle)] pl-2.5">
          <div className="hidden sm:block text-right">
            <p className="text-xs font-semibold text-[var(--text-primary)] leading-tight">
              {user?.name}
            </p>
            <p className="text-[10px] text-[var(--text-muted)]">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-rose-500 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
