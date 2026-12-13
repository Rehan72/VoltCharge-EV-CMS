import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bolt,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  DollarSign,
  Gauge,
  MapPin,
  Plug,
  PowerOff,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { dashboardService, infrastructureService, operationsService } from '@/services/apiServices';
import { useAppDispatch, useAppSelector, useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatKwh, formatUtcDate } from '@/lib/formatters';
import { EmptyState, PageHeader, ErrorState } from '@/components/common/CommonBlocks';
import { KpiCard } from '@/components/common/KpiCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { EnergyTimeChart, RevenueBarChart } from '@/components/charts/Charts';
import { setActiveTenantId } from '@/store/authSlice';
import { setCurrency, setTimezone } from '@/store/uiSlice';
import { Skeleton } from '@/components/ui/Primitives';
import type { CurrencyCode } from '@/types';

const CURRENCY_OPTIONS: Array<{ code: CurrencyCode; label: string }> = [
  { code: 'INR', label: 'INR ₹' },
  { code: 'AED', label: 'AED د.إ' },
  { code: 'SAR', label: 'SAR ر.س' },
  { code: 'USD', label: 'USD $' },
  { code: 'EUR', label: 'EUR €' },
];

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'Australia/Sydney',
  'UTC',
];

type DashboardMetric = {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: ReactNode;
  accent?: 'teal' | 'emerald' | 'amber' | 'rose' | 'sky';
};

type DashboardMetricGroup = {
  title: string;
  metrics: DashboardMetric[];
};

function dateInTimezone(timezone: string, date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function shiftDate(date: string, days: number) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function OverviewPage() {
  const currency = useAppSelector((s) => s.ui.currency);
  const timezone = useAppSelector((s) => s.ui.timezone);
  const { user, activeTenantId, can } = useAuth();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [chargerType, setChargerType] = useState('');
  const [dateRange, setDateRange] = useState(() => ({
    from: shiftDate(dateInTimezone(timezone), -13),
    to: dateInTimezone(timezone),
  }));
  const organizationId = activeTenantId || user?.organizationId || '';
  const filters = {
    ...dateRange,
    timezone,
    locationId: locationId || undefined,
    chargerType: chargerType || undefined,
  };
  const dateRangeValid = dateRange.from <= dateRange.to;
  const setLastDays = (days: number) => {
    const to = dateInTimezone(timezone);
    setDateRange({ from: shiftDate(to, -(days - 1)), to });
  };
  const isLastDaysSelected = (days: number) => {
    const to = dateInTimezone(timezone);
    return dateRange.to === to && dateRange.from === shiftDate(to, -(days - 1));
  };

  const locationsQuery = useQuery({
    queryKey: ['dashboard', 'filter-locations', organizationId],
    queryFn: () => infrastructureService.listLocations({ limit: 100 }),
    enabled: can('locations:view'),
  });
  const organizationsQuery = useQuery({
    queryKey: ['dashboard', 'filter-organizations'],
    queryFn: operationsService.listOrganizations,
    enabled: user?.role === 'Super Admin',
  });
  const overviewQuery = useQuery({
    queryKey: [
      'dashboard',
      'overview',
      organizationId,
      dateRange.from,
      dateRange.to,
      locationId,
      chargerType,
      timezone,
    ],
    queryFn: () => dashboardService.getOverview(filters),
    enabled: dateRangeValid,
    refetchInterval: 30_000,
  });

  const analyticsQuery = useQuery({
    queryKey: [
      'dashboard',
      'analytics',
      organizationId,
      dateRange.from,
      dateRange.to,
      locationId,
      chargerType,
      timezone,
    ],
    queryFn: () => dashboardService.getAnalytics({ ...filters, period: 'daily' }),
    enabled: dateRangeValid,
  });

  if (overviewQuery.isError) {
    return (
      <ErrorState
        message={(overviewQuery.error as Error)?.message}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }

  const loading = overviewQuery.isLoading;
  const kpis = overviewQuery.data?.kpis || {};
  const noMatchingChargers = !loading && (kpis.totalChargers ?? 0) === 0 && Boolean(locationId || chargerType);
  const liveStations = overviewQuery.data?.liveStations || [];
  const recentSessions = overviewQuery.data?.recentSessions || [];
  const recentTransactions = overviewQuery.data?.recentTransactions || [];
  const timeSeries = analyticsQuery.data?.timeSeries || [];

  const exportReport = () => {
    const rows: unknown[][] = [
      ['Group', 'Metric', 'Value'],
      ['Filters', 'Date range', `${dateRange.from} to ${dateRange.to}`],
      ['Filters', 'Currency display', currency],
      ['Filters', 'Timezone', timezone],
      ['Infrastructure', 'Locations', kpis.totalLocations ?? 0],
      ['Infrastructure', 'Chargers', kpis.totalChargers ?? 0],
      ['Infrastructure', 'EVSEs', kpis.totalEvses ?? 0],
      ['Infrastructure', 'Connectors', kpis.totalConnectors ?? 0],
      ['Availability', 'Available connectors', kpis.availablePorts ?? 0],
      ['Availability', 'Occupied connectors', kpis.occupiedPorts ?? 0],
      ['Availability', 'Unavailable connectors', kpis.offlinePorts ?? 0],
      ['Availability', 'Faulted connectors', kpis.faultedPorts ?? 0],
      ['Operations', 'Active sessions', kpis.activeSessions ?? 0],
      ['Operations', 'Energy delivered (kWh)', kpis.totalEnergyDelivered ?? 0],
      ['Operations', 'Downtime (minutes)', kpis.totalDowntimeMinutes ?? 0],
      ['Finance', 'Revenue', kpis.totalRevenue ?? 0],
      ['Finance', 'Average session cost', kpis.avgSessionCost ?? 0],
      ['Finance', 'Utilization (%)', kpis.chargerUtilization ?? 0],
      ['Date', 'Energy (kWh)', 'Revenue'],
      ...timeSeries.map((point: any) => [point.label, point.energyKwh, point.revenue]),
    ];
    const csv = rows
      .map((row) =>
        row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
      )
      .join('\r\n');
    const downloadUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = downloadUrl;
    anchor.download = `voltcharge-dashboard-${dateRange.from}-${dateRange.to}.csv`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  };

  const groups: DashboardMetricGroup[] = [
    {
      title: 'Infrastructure',
      metrics: [
        { title: 'Locations', value: kpis.totalLocations ?? 0, icon: <MapPin className="h-4 w-4" /> },
        {
          title: 'Chargers',
          value: kpis.totalChargers ?? 0,
          subtitle: `${kpis.onlineChargers ?? 0} online · ${kpis.offlineChargers ?? 0} offline · ${kpis.faultedChargers ?? 0} faulted`,
          icon: <Bolt className="h-4 w-4" />,
        },
        { title: 'EVSEs', value: kpis.totalEvses ?? 0, icon: <Cpu className="h-4 w-4" /> },
        { title: 'Connectors', value: kpis.totalConnectors ?? 0, icon: <Plug className="h-4 w-4" /> },
      ],
    },
    {
      title: 'Availability · Connectors',
      metrics: [
        { title: 'Available', value: kpis.availablePorts ?? 0, icon: <CheckCircle2 className="h-4 w-4" />, accent: 'emerald' as const },
        { title: 'Occupied', value: kpis.occupiedPorts ?? 0, icon: <BatteryCharging className="h-4 w-4" />, accent: 'sky' as const },
        { title: 'Offline', value: kpis.offlinePorts ?? 0, icon: <PowerOff className="h-4 w-4" />, accent: 'amber' as const },
        { title: 'Faulted', value: kpis.faultedPorts ?? 0, icon: <AlertTriangle className="h-4 w-4" />, accent: 'rose' as const },
      ],
    },
    {
      title: 'Operations',
      metrics: [
        { title: 'Active sessions', value: kpis.activeSessions ?? 0, icon: <Activity className="h-4 w-4" />, accent: 'sky' as const },
        { title: 'Energy delivered', value: `${(kpis.totalEnergyDelivered ?? 0).toFixed(1)} kWh`, icon: <Zap className="h-4 w-4" /> },
        {
          title: 'Downtime',
          value: `${kpis.totalDowntimeMinutes ?? 0} min`,
          subtitle: `${kpis.openMaintenanceTickets ?? 0} open maintenance tickets`,
          icon: <Clock className="h-4 w-4" />,
          accent: 'amber' as const,
        },
      ],
    },
    {
      title: 'Finance',
      metrics: [
        { title: 'Revenue', value: formatCurrency(kpis.totalRevenue ?? 0, currency), icon: <DollarSign className="h-4 w-4" />, accent: 'emerald' as const },
        { title: 'Avg. session cost', value: formatCurrency(kpis.avgSessionCost ?? 0, currency), icon: <DollarSign className="h-4 w-4" /> },
        { title: 'Utilization', value: `${kpis.chargerUtilization ?? 0}%`, icon: <Gauge className="h-4 w-4" />, accent: 'teal' as const },
      ],
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Network Operations Overview"
        description="Infrastructure health, availability, operations, and financial performance."
      />

      <section
        aria-label="Dashboard filters"
        className="grid gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-11"
      >
        <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-3 2xl:col-span-4 2xl:grid-cols-[1.4fr_1.4fr_1fr]">
          <Input
            label="From"
            name="dashboard-from"
            type="date"
            value={dateRange.from}
            max={dateRange.to || undefined}
            onChange={(event) => setDateRange((range) => ({ ...range, from: event.target.value }))}
          />
          <Input
            label="To"
            name="dashboard-to"
            type="date"
            value={dateRange.to}
            min={dateRange.from || undefined}
            onChange={(event) => setDateRange((range) => ({ ...range, to: event.target.value }))}
          />
          <div className="space-y-1.5">
            <p className="block text-xs font-medium text-[var(--text-secondary)]">Quick range</p>
            <div role="group" aria-label="Quick date ranges" className="flex h-9 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            {[
              { label: 'Today', days: 1 },
              { label: '7 days', days: 7 },
              { label: '30 days', days: 30 },
            ].map(({ label, days }) => (
              <button
                key={days}
                type="button"
                aria-pressed={isLastDaysSelected(days)}
                onClick={() => setLastDays(days)}
                className={`min-w-0 flex-1 whitespace-nowrap rounded-md px-1 text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-600 ${
                  isLastDaysSelected(days)
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {label}
              </button>
            ))}
            </div>
          </div>
        </div>
        <Select
          label="Location"
          name="dashboard-location"
          value={locationId}
          onChange={(event) => setLocationId(event.target.value)}
        >
          <option value="">All locations</option>
          {(locationsQuery.data?.data || []).map((location: any) => (
            <option key={location._id} value={location._id}>{location.name}</option>
          ))}
        </Select>
        <Select
          label="Charger type"
          name="dashboard-charger-type"
          value={chargerType}
          onChange={(event) => setChargerType(event.target.value)}
        >
          <option value="">All chargers</option>
          <option value="AC">AC</option>
          <option value="DC">DC</option>
        </Select>
        <div className="2xl:col-span-2">
          <Select
            label="Organization"
            name="dashboard-organization"
            value={organizationId}
            title={(organizationsQuery.data || []).find((organization: any) => organization._id === organizationId)?.name || 'Organization'}
            disabled={user?.role !== 'Super Admin'}
            onChange={(event) => {
              dispatch(setActiveTenantId(event.target.value === user?.organizationId ? null : event.target.value));
              setLocationId('');
              queryClient.invalidateQueries();
            }}
          >
            {user?.role === 'Super Admin' ? (
              <>
                {(organizationsQuery.data || []).map((organization: any) => (
                  <option key={organization._id} value={organization._id} title={organization.name}>{organization.name}</option>
                ))}
                {!(organizationsQuery.data || []).length && <option value={organizationId}>Current organization</option>}
              </>
            ) : (
              <option value={organizationId}>My organization</option>
            )}
          </Select>
        </div>
        <Select
          label="Currency display"
          name="dashboard-currency"
          value={currency}
          onChange={(event) => dispatch(setCurrency(event.target.value as CurrencyCode))}
        >
          {CURRENCY_OPTIONS.map((option) => (
            <option key={option.code} value={option.code}>{option.label}</option>
          ))}
        </Select>
        <Select
          label="Timezone"
          name="dashboard-timezone"
          value={timezone}
          onChange={(event) => dispatch(setTimezone(event.target.value))}
        >
          {!TIMEZONE_OPTIONS.includes(timezone) && <option value={timezone}>{timezone}</option>}
          {TIMEZONE_OPTIONS.map((option) => <option key={option} value={option}>{option}</option>)}
        </Select>
        <div className="flex items-end sm:col-span-2 lg:col-span-1">
          <Button
            className="w-full whitespace-nowrap px-2 text-xs"
            variant="outline"
            onClick={exportReport}
            disabled={loading || overviewQuery.isError || analyticsQuery.isLoading || analyticsQuery.isError || !dateRangeValid}
          >
            <Download className="h-4 w-4" /> Export report
          </Button>
        </div>
      </section>
      <p className="text-[11px] text-[var(--text-muted)]">
        Amounts use the selected display currency; values are not converted between currencies.
      </p>
      {!dateRangeValid && <p role="alert" className="text-xs text-rose-600">The start date must be on or before the end date.</p>}

      {noMatchingChargers && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span>No chargers match the selected filters. KPI values reflect the current backend results.</span>
          <Button
            variant="ghost"
            className="h-7 px-2 text-xs text-amber-900 hover:bg-amber-100"
            onClick={() => {
              setLocationId('');
              setChargerType('');
            }}
          >
            Clear location and type
          </Button>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {groups.map((group) => (
          <section key={group.title} aria-label={`${group.title} metrics`} className="space-y-2">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {group.title}
            </h2>
            <div className={`grid grid-cols-1 gap-3 ${group.metrics.length === 4 ? 'sm:grid-cols-2 2xl:grid-cols-4' : 'sm:grid-cols-3'}`}>
              {group.metrics.map((metric) => (
                <KpiCard
                  key={metric.title}
                  title={metric.title}
                  value={metric.value}
                  subtitle={metric.subtitle}
                  icon={metric.icon}
                  accent={metric.accent}
                  loading={loading}
                  compact
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      {(kpis.unclassifiedPorts ?? 0) > 0 && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {kpis.unclassifiedPorts} connector(s) have statuses outside the availability totals; review their records.
        </p>
      )}

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Energy Consumption Trend (kWh)</CardTitle>
            <Link to="/analytics" className="text-xs font-medium text-teal-600 hover:underline">
              Full Analytics
            </Link>
          </CardHeader>
          <CardContent>
            {analyticsQuery.isError ? (
              <ErrorState message={(analyticsQuery.error as Error)?.message} onRetry={() => analyticsQuery.refetch()} />
            ) : analyticsQuery.isLoading ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <EnergyTimeChart data={timeSeries} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Revenue Analytics ({currency})</CardTitle>
            <Link to="/transactions" className="text-xs font-medium text-teal-600 hover:underline">
              View Billing
            </Link>
          </CardHeader>
          <CardContent>
            {analyticsQuery.isError ? (
              <ErrorState message={(analyticsQuery.error as Error)?.message} onRetry={() => analyticsQuery.refetch()} />
            ) : analyticsQuery.isLoading ? (
              <Skeleton className="h-56 w-full" />
            ) : (
              <RevenueBarChart data={timeSeries} />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Live Station Status, Recent Sessions, Recent Transactions */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Live Station Status</CardTitle>
            <Link to="/stations" className="text-xs font-medium text-teal-600 hover:underline">
              Manage All
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {liveStations.length === 0 ? (
              <div className="p-4"><EmptyState title="No chargers in this view" description="Adjust the location or charger filters." /></div>
            ) : liveStations.map((st: any) => (
              <div key={st._id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text-primary)] truncate">{st.name}</p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    {st.chargerId} &bull; {st.maxPowerKw} kW
                  </p>
                </div>
                <StatusBadge status={st.status} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Charging Sessions</CardTitle>
            <Link to="/sessions" className="text-xs font-medium text-teal-600 hover:underline">
              Live Monitor
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {recentSessions.length === 0 ? (
              <div className="p-4"><EmptyState title="No recent sessions" description="Sessions matching these filters will appear here." /></div>
            ) : recentSessions.map((ses: any) => (
              <div key={ses._id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-medium text-[var(--text-primary)] truncate">
                    {ses.sessionId}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {ses.driverId?.name} &bull; {formatKwh(ses.energyConsumedKwh)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <StatusBadge status={ses.status} />
                  <p className="mt-1 text-[11px] font-medium tabular-nums">
                    {formatCurrency(ses.costBreakdown?.totalAmount, ses.costBreakdown?.currency || currency)}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Transactions</CardTitle>
            <Link to="/transactions" className="text-xs font-medium text-teal-600 hover:underline">
              Ledger
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {recentTransactions.length === 0 ? (
              <div className="p-4"><EmptyState title="No recent transactions" description="Transactions matching these filters will appear here." /></div>
            ) : recentTransactions.map((tx: any) => (
              <div key={tx._id} className="flex items-center justify-between px-5 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-mono font-medium text-[var(--text-primary)] truncate">
                    {tx.transactionRef}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {tx.paymentMethod} &bull; {formatUtcDate(tx.processedAt, timezone)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-semibold tabular-nums text-[var(--text-primary)]">
                    {formatCurrency(tx.amount, tx.currency || currency)}
                  </p>
                  <StatusBadge status={tx.status} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
