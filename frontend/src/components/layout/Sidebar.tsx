import { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Bolt,
  CalendarClock,
  CreditCard,
  Calculator,
  Clock3,
  History,
  Link2,
  LayoutDashboard,
  Map,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  ReceiptText,
  Settings,
  ShieldCheck,
  Tag,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAppDispatch, useAppSelector, useAuth } from '@/hooks/useAuth';
import { setMobileNavOpen, toggleSidebar } from '@/store/uiSlice';
import { cn } from '@/lib/cn';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard:view' },
      { to: '/map', label: 'Network Map', icon: Map, permission: 'locations:view' },
      { to: '/notifications', label: 'Notifications', icon: Bell },
    ],
  },
  {
    title: 'Infrastructure',
    items: [
      { to: '/locations', label: 'Locations & Sites', icon: MapPin, permission: 'locations:view' },
      { to: '/stations', label: 'Chargers & Ports', icon: Bolt, permission: 'chargers:view' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { to: '/sessions', label: 'Charging Sessions', icon: Activity, permission: 'sessions:view' },
      { to: '/reservations', label: 'Reservations', icon: CalendarClock, permission: 'reservations:view' },
      { to: '/drivers', label: 'Drivers & RFID', icon: Users, permission: 'drivers:view' },
      { to: '/fleets', label: 'Fleets', icon: Truck, permission: 'fleets:view' },
    ],
  },
  {
    title: 'Finance & Energy',
    items: [
      { to: '/transactions', label: 'Billing & Invoices', icon: CreditCard, permission: 'transactions:view' },
      { to: '/tariffs', label: 'Tariff Plans', icon: Tag, permission: 'tariffs:view' },
      { to: '/tariffs/time-of-use', label: 'Time-of-Use Pricing', icon: Clock3, permission: 'tariffs:view' },
      { to: '/tariff-assignments', label: 'Tariff Assignments', icon: Link2, permission: 'tariffs:view' },
      { to: '/promotions', label: 'Promotions & Discounts', icon: Percent, permission: 'tariffs:view' },
      { to: '/pricing-simulator', label: 'Pricing Simulator', icon: Calculator, permission: 'tariffs:view' },
      { to: '/tax-configurations', label: 'Tax Configuration', icon: ReceiptText, permission: 'tariffs:view' },
      { to: '/tariff-history', label: 'Tariff History', icon: History, permission: 'tariffs:view' },
      { to: '/maintenance', label: 'Maintenance & Power', icon: Wrench, permission: 'maintenance:view' },
      { to: '/analytics', label: 'Analytics & Reports', icon: BarChart3, permission: 'analytics:view' },
    ],
  },
  {
    title: 'Administration',
    items: [
      { to: '/settings', label: 'Settings & RBAC', icon: Settings, permission: 'settings:view' },
    ],
  },
];

export function Sidebar() {
  const collapsed = useAppSelector((s) => s.ui.sidebarCollapsed);
  const mobileOpen = useAppSelector((s) => s.ui.mobileNavOpen);
  const { can, user } = useAuth();
  const dispatch = useAppDispatch();
  const wasMobileOpen = useRef(false);

  useEffect(() => {
    if (mobileOpen) {
      document.querySelector<HTMLElement>('.mobile-nav-panel a')?.focus();
      wasMobileOpen.current = true;
      return;
    }
    if (wasMobileOpen.current) {
      document.getElementById('mobile-navigation-trigger')?.focus();
      wasMobileOpen.current = false;
    }
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dispatch(setMobileNavOpen(false));
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen, dispatch]);

  const renderContent = (isMobile = false) => (
    <div className="flex h-full flex-col">
      <div className="flex h-15 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950">
            <Bolt className="h-4.5 w-4.5" />
          </div>
          {(!collapsed || isMobile) && (
            <div className="truncate">
              <p className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
                VoltCharge
              </p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-teal-600 dark:text-teal-400">
                Enterprise EV CMS
              </p>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => dispatch(setMobileNavOpen(false))}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => dispatch(toggleSidebar())}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.permission || can(item.permission)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title}>
              {(!collapsed || isMobile) && (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {group.title}
                </p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => isMobile && dispatch(setMobileNavOpen(false))}
                      title={collapsed && !isMobile ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                          isActive
                            ? 'bg-teal-500/12 text-teal-700 dark:text-teal-300'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]',
                          collapsed && !isMobile && 'justify-center px-2'
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {(!collapsed || isMobile) && user && (
        <div className="border-t border-[var(--border-subtle)] p-3">
          <div className="flex items-center gap-2 rounded-lg bg-[var(--bg-elevated)]/70 px-2.5 py-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-[var(--text-primary)]">{user.role}</p>
              <p className="truncate text-[10px] text-[var(--text-muted)]">
                {user.organization?.code || 'TENANT'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden h-full min-h-0 lg:flex flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-200 shrink-0 no-print',
          collapsed ? 'w-[68px]' : 'w-[256px]'
        )}
      >
        {renderContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => dispatch(setMobileNavOpen(false))}
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Primary navigation"
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const focusable = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  'button:not([disabled]), a[href]'
                )
              );
              if (!focusable.length) return;
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
              }
            }}
            className="mobile-nav-panel relative z-10 h-full min-h-0 w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            {renderContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
