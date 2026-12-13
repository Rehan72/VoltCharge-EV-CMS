import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Search, Square } from 'lucide-react';
import {
  fleetService,
  infrastructureService,
  sessionService,
} from '@/services/apiServices';
import { useAppSelector, useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { useSearchParamState } from '@/hooks/useSearchParamState';
import {
  formatCurrency,
  formatDuration,
  formatKwh,
  formatUtcDate,
} from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Drawer, Modal } from '@/components/ui/Modal';
import type { ChargingSessionItem } from '@/types';

export function SessionsPage() {
  const { can } = useAuth();
  const timezone = useAppSelector((s) => s.ui.timezone);
  const currency = useAppSelector((s) => s.ui.currency);
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(10);

  const [search, setSearch] = useSearchParamState();
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search);

  const [startOpen, setStartOpen] = useState(false);
  const [stopTarget, setStopTarget] = useState<ChargingSessionItem | null>(null);
  const [detailSession, setDetailSession] = useState<ChargingSessionItem | null>(null);

  const [startForm, setStartForm] = useState({
    connectorId: '',
    driverId: '',
    vehicleId: '',
    paymentMethod: 'Wallet',
    authMethod: 'App',
  });
  const [stopEnergy, setStopEnergy] = useState(24.5);
  const [stopIdle, setStopIdle] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['sessions', page, limit, debouncedSearch, statusFilter],
    queryFn: () =>
      sessionService.listSessions({
        page,
        limit,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
      }),
    refetchInterval: 10_000,
  });
  const hasActiveSessions = (data?.data || []).some((session: ChargingSessionItem) =>
    ['Preparing', 'Active', 'Suspended'].includes(session.status)
  );

  useEffect(() => {
    if (!hasActiveSessions) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveSessions]);

  const connectorsQuery = useQuery({
    queryKey: ['connectors', 'available'],
    queryFn: () => infrastructureService.listConnectors({ status: 'Available' }),
    enabled: startOpen,
  });

  const driversQuery = useQuery({
    queryKey: ['drivers', 'dropdown'],
    queryFn: () => fleetService.listDrivers({ limit: 100 }),
    enabled: startOpen,
  });

  const startMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => sessionService.startSession(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setStartOpen(false);
    },
  });

  const stopMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      sessionService.stopSession(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      setStopTarget(null);
    },
  });

  const columns: Column<ChargingSessionItem>[] = [
    {
      key: 'id',
      header: 'Session & OCPP TX',
      sortValue: (s) => s.sessionId,
      render: (s) => (
        <div>
          <p className="font-mono text-xs font-semibold">{s.sessionId}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">{s.transactionId}</p>
        </div>
      ),
    },
    {
      key: 'infra',
      header: 'Location / Charger / Port',
      sortValue: (s) => s.chargerId?.name || '',
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium">{s.chargerId?.name || '—'}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {s.locationId?.name} &bull; {s.connectorId?.portId} ({s.connectorId?.standard})
          </p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver & Vehicle',
      sortValue: (s) => s.driverId?.name || '',
      render: (s) => (
        <div className="text-xs">
          <p className="font-medium">{s.driverId?.name || '—'}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {s.vehicleId ? `${s.vehicleId.make} ${s.vehicleId.model} (${s.vehicleId.licensePlate})` : s.authMethod}
          </p>
        </div>
      ),
    },
    {
      key: 'metrics',
      header: 'Energy, Progress & Elapsed',
      sortValue: (s) => s.energyConsumedKwh,
      render: (s) => (
        <div className="text-xs tabular-nums">
          <p className="font-semibold text-teal-600 dark:text-teal-400">
            {formatKwh(s.energyConsumedKwh)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {formatDuration(
              ['Preparing', 'Active', 'Suspended'].includes(s.status)
                ? Math.max(
                    s.durationMinutes || 0,
                    Math.floor(Math.max(0, now - new Date(s.startTime).getTime()) / 60_000)
                  )
                : s.durationMinutes
            )}
            {['Preparing', 'Active', 'Suspended'].includes(s.status) && ' elapsed'}
          </p>
          {s.status === 'Active' && (
            <div className="mt-1.5 flex items-center gap-2">
              <progress
                className="h-1.5 w-16 accent-teal-600"
                value={s.stateOfChargePercent}
                max={100}
                aria-label={`Battery state of charge ${s.stateOfChargePercent}%`}
              />
              <span className="text-[10px] text-[var(--text-muted)]">
                {s.currentPowerKw} kW · {s.stateOfChargePercent}%
              </span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'cost',
      header: 'Cost & Payment',
      sortValue: (s) => s.costBreakdown?.totalAmount ?? 0,
      render: (s) => (
        <div className="text-xs tabular-nums">
          <p className="font-semibold">
            {formatCurrency(s.costBreakdown?.totalAmount, s.costBreakdown?.currency || currency)}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {s.paymentMethod} &bull; {s.paymentStatus}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge status={s.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => (
        <div onClick={(e) => e.stopPropagation()}>
          {['Active', 'Preparing', 'Suspended'].includes(s.status) && can('sessions:manage') && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setStopTarget(s);
                setStopEnergy(Math.max(s.energyConsumedKwh || 15, 18.5));
                setStopIdle(0);
              }}
            >
              <Square className="h-3 w-3" /> Stop
            </Button>
          )}
        </div>
      ),
    },
  ];

  const handleStartSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const availableConns = connectorsQuery.data || [];
    const drivers = driversQuery.data?.data || [];
    startMutation.mutate({
      connectorId: startForm.connectorId || availableConns[0]?._id,
      driverId: startForm.driverId || drivers[0]?._id,
      vehicleId: startForm.vehicleId || null,
      paymentMethod: startForm.paymentMethod,
      authMethod: startForm.authMethod,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Charging Sessions"
        description="Monitor live charging sessions, remote start/stop operations, meter readings, and immutable tariff snapshots."
        actions={
          can('sessions:manage') && (
            <Button onClick={() => setStartOpen(true)}>
              <Play className="h-4 w-4" /> Start Session
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              resetPage();
            }}
            placeholder="Search session ID or OCPP TX..."
            className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            resetPage();
          }}
          className="w-44"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active (Live)</option>
          <option value="Completed">Completed</option>
          <option value="Faulted">Faulted</option>
          <option value="Cancelled">Cancelled</option>
        </Select>
      </div>

      <DataTable
        columns={columns}
        data={data?.data || []}
        loading={isLoading}
        error={isError ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={setPage}
        onRowClick={(s) => setDetailSession(s)}
      />

      {/* Start Session Modal */}
      <Modal
        open={startOpen}
        onClose={() => setStartOpen(false)}
        title="Start Charging Session"
        description="Captures the active Tariff Snapshot at start and prevents conflicting connector sessions."
      >
        <form onSubmit={handleStartSubmit} className="space-y-4">
          <Select
            label="Available Connector / Port"
            value={startForm.connectorId || connectorsQuery.data?.[0]?._id || ''}
            onChange={(e) => setStartForm({ ...startForm, connectorId: e.target.value })}
          >
            {(connectorsQuery.data || []).map((cn: any) => (
              <option key={cn._id} value={cn._id}>
                {cn.portId} — {cn.chargerId?.name} ({cn.standard} {cn.maxPowerKw} kW)
              </option>
            ))}
          </Select>

          <Select
            label="Driver"
            value={startForm.driverId || driversQuery.data?.data?.[0]?._id || ''}
            onChange={(e) => setStartForm({ ...startForm, driverId: e.target.value })}
          >
            {(driversQuery.data?.data || []).map((drv: any) => (
              <option key={drv._id} value={drv._id}>
                {drv.name} ({drv.driverCode})
              </option>
            ))}
          </Select>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Payment Method"
              value={startForm.paymentMethod}
              onChange={(e) => setStartForm({ ...startForm, paymentMethod: e.target.value })}
            >
              <option value="Wallet">Wallet</option>
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="RFID">RFID</option>
              <option value="FleetInvoice">Fleet Invoice</option>
            </Select>
            <Select
              label="Auth Method"
              value={startForm.authMethod}
              onChange={(e) => setStartForm({ ...startForm, authMethod: e.target.value })}
            >
              <option value="App">Mobile App</option>
              <option value="RFID">RFID Card</option>
              <option value="Remote">Remote Operator</option>
              <option value="PlugAndCharge">Plug & Charge</option>
            </Select>
          </div>

          {startMutation.isError && (
            <p className="text-xs text-rose-500">{(startMutation.error as Error).message}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setStartOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={startMutation.isPending}>
              Authorize & Start Session
            </Button>
          </div>
        </form>
      </Modal>

      {/* Stop Session Modal */}
      <Modal
        open={Boolean(stopTarget)}
        onClose={() => setStopTarget(null)}
        title={`Stop Session: ${stopTarget?.sessionId}`}
        description="Finalizes meter reading, computes cost from frozen tariff snapshot, and generates payment & invoice."
        size="sm"
      >
        <div className="space-y-4">
          <Input
            label="Final Energy Delivered (kWh)"
            type="number"
            step="0.1"
            value={stopEnergy}
            onChange={(e) => setStopEnergy(Number(e.target.value))}
          />
          <Input
            label="Idle Minutes (after charge complete)"
            type="number"
            value={stopIdle}
            onChange={(e) => setStopIdle(Number(e.target.value))}
          />
          {stopMutation.isError && (
            <p className="text-xs text-rose-500">{(stopMutation.error as Error).message}</p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStopTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={stopMutation.isPending}
              onClick={() =>
                stopTarget &&
                stopMutation.mutate({
                  id: stopTarget._id,
                  payload: { energyConsumedKwh: stopEnergy, idleMinutes: stopIdle },
                })
              }
            >
              Confirm Remote Stop
            </Button>
          </div>
        </div>
      </Modal>

      {/* Session Detail Drawer with Tariff Snapshot & Breakdown */}
      <Drawer
        open={Boolean(detailSession)}
        onClose={() => setDetailSession(null)}
        title={detailSession?.sessionId || ''}
        subtitle={detailSession ? `OCPP TX: ${detailSession.transactionId}` : ''}
      >
        {detailSession && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between">
              <StatusBadge status={detailSession.status} />
              <span className="text-[var(--text-muted)]">
                Started: {formatUtcDate(detailSession.startTime, timezone, true)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-subtle)] p-4">
              <div>
                <p className="text-[var(--text-muted)]">Meter Start / Stop</p>
                <p className="font-mono font-medium">
                  {detailSession.meterStartKwh} → {detailSession.meterStopKwh ?? 'Live'} kWh
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Energy & Duration</p>
                <p className="font-semibold">
                  {formatKwh(detailSession.energyConsumedKwh)} ({formatDuration(detailSession.durationMinutes)})
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">EVSE / Connector</p>
                <p className="font-mono">
                  {detailSession.evseId?.evseId} / {detailSession.connectorId?.portId}
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Driver</p>
                <p className="font-medium">{detailSession.driverId?.name}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] p-4 space-y-2">
              <h4 className="font-semibold uppercase tracking-wider text-[11px] text-teal-600 dark:text-teal-400">
                Applied Tariff Snapshot ({detailSession.tariffSnapshot?.code})
              </h4>
              <p className="text-[var(--text-muted)]">
                Rule: {detailSession.tariffSnapshot?.appliedRuleName} &bull; Discount:{' '}
                {detailSession.tariffSnapshot?.appliedDiscountPercent}%
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                <span>Rate: {detailSession.tariffSnapshot?.energyPricePerKwh}/kWh</span>
                <span>Time: {detailSession.tariffSnapshot?.timePricePerMinute}/min</span>
                <span>Start Fee: {detailSession.tariffSnapshot?.sessionStartFee}</span>
                <span>GST/Tax: {detailSession.tariffSnapshot?.taxRatePercent}%</span>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 space-y-1.5">
              <h4 className="font-semibold uppercase tracking-wider text-[11px] text-[var(--text-muted)] mb-2">
                Cost Breakdown
              </h4>
              <div className="flex justify-between">
                <span>Energy Cost</span>
                <span className="font-mono">
                  {formatCurrency(detailSession.costBreakdown?.energyCost, detailSession.costBreakdown?.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Time & Start Fees</span>
                <span className="font-mono">
                  {formatCurrency(
                    (detailSession.costBreakdown?.timeCost || 0) +
                      (detailSession.costBreakdown?.sessionStartFee || 0),
                    detailSession.costBreakdown?.currency
                  )}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Idle Fee</span>
                <span className="font-mono">
                  {formatCurrency(detailSession.costBreakdown?.idleFee, detailSession.costBreakdown?.currency)}
                </span>
              </div>
              <div className="flex justify-between text-emerald-600">
                <span>Fleet/Member Discount</span>
                <span className="font-mono">
                  -{formatCurrency(detailSession.costBreakdown?.discountAmount, detailSession.costBreakdown?.currency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Service + Tax</span>
                <span className="font-mono">
                  {formatCurrency(
                    (detailSession.costBreakdown?.serviceCharge || 0) +
                      (detailSession.costBreakdown?.taxAmount || 0),
                    detailSession.costBreakdown?.currency
                  )}
                </span>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 font-bold text-sm">
                <span>Total Amount</span>
                <span className="font-mono">
                  {formatCurrency(detailSession.costBreakdown?.totalAmount, detailSession.costBreakdown?.currency)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
