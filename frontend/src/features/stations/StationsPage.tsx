import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, RotateCw, Search, Trash2 } from 'lucide-react';
import { infrastructureService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { useSearchParamState } from '@/hooks/useSearchParamState';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Drawer, Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';
import { formatUtcDate } from '@/lib/formatters';
import { useAppSelector } from '@/hooks/useAuth';
import type { ChargerItem } from '@/types';

const POWER_RATINGS = {
  AC: [3.3, 7.4, 11, 22],
  DC: [30, 60, 120, 150, 240, 350],
};
const CONNECTOR_STANDARDS = {
  AC: ['Type 2', 'GB/T', 'NACS'],
  DC: ['CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'],
};

export function StationsPage() {
  const { can } = useAuth();
  const timezone = useAppSelector((s) => s.ui.timezone);
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(10);

  const [search, setSearch] = useSearchParamState();
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const debouncedSearch = useDebounce(search);

  const [drawerCharger, setDrawerCharger] = useState<ChargerItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ChargerItem | null>(null);

  const [form, setForm] = useState({
    locationId: '',
    chargerId: '',
    name: '',
    serialNumber: '',
    manufacturer: 'ABB E-mobility',
    model: 'Terra 184',
    chargerType: 'DC',
    maxPowerKw: 150,
    maxVoltage: 920,
    maxCurrent: 375,
    portCount: 2,
    ocppVersion: '2.0.1',
    networkConnectivity: '4G/LTE',
    defaultConnectorStandard: 'CCS2',
  });
  const powerRatings = POWER_RATINGS[form.chargerType as keyof typeof POWER_RATINGS];
  const connectorStandards =
    CONNECTOR_STANDARDS[form.chargerType as keyof typeof CONNECTOR_STANDARDS];

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['chargers', page, limit, debouncedSearch, statusFilter, typeFilter],
    queryFn: () =>
      infrastructureService.listChargers({
        page,
        limit,
        search: debouncedSearch || undefined,
        status: statusFilter || undefined,
        chargerType: typeFilter || undefined,
      }),
  });

  const locationsQuery = useQuery({
    queryKey: ['locations', 'dropdown'],
    queryFn: () => infrastructureService.listLocations({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => infrastructureService.createCharger(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chargers'] });
      queryClient.invalidateQueries({ queryKey: ['locations'] });
      setCreateOpen(false);
    },
  });

  const remoteMutation = useMutation({
    mutationFn: ({ id, action, status }: { id: string; action: string; status?: string }) =>
      infrastructureService.remoteAction(id, { action, status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chargers'] });
      if (drawerCharger) {
        infrastructureService.getCharger(drawerCharger._id).then(setDrawerCharger);
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => infrastructureService.deleteCharger(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chargers'] });
      setDeleteTarget(null);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    createMutation.mutate({
      ...form,
      maxPowerKw: Number(form.maxPowerKw),
      maxVoltage: Number(form.maxVoltage),
      maxCurrent: Number(form.maxCurrent),
      portCount: Number(form.portCount),
      autoProvisionPorts: true,
    });
  };

  const columns: Column<ChargerItem>[] = [
    {
      key: 'charger',
      header: 'Charger & Hardware',
      sortValue: (ch) => ch.name,
      render: (ch) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{ch.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            {ch.chargerId} &bull; {ch.manufacturer} {ch.model}
          </p>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      sortValue: (ch) => ch.locationId?.name || '',
      render: (ch) => (
        <div className="text-xs">
          <p>{ch.locationId?.name || '—'}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{ch.locationId?.city}</p>
        </div>
      ),
    },
    {
      key: 'power',
      header: 'Type & Rating',
      sortValue: (ch) => ch.maxPowerKw,
      render: (ch) => (
        <div className="text-xs">
          <Badge variant={ch.chargerType === 'DC' ? 'teal' : 'neutral'}>
            {ch.chargerType} {ch.maxPowerKw} kW
          </Badge>
          <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
            {ch.evses?.length || 0} EVSE / {ch.connectors?.length || 0} Ports
          </p>
        </div>
      ),
    },
    {
      key: 'ocpp',
      header: 'OCPP & Heartbeat',
      sortValue: (ch) => ch.lastHeartbeat ? new Date(ch.lastHeartbeat) : null,
      render: (ch) => (
        <div className="text-xs">
          <p className="font-mono">OCPP {ch.ocppVersion}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {formatUtcDate(ch.lastHeartbeat, timezone)}
          </p>
        </div>
      ),
    },
    {
      key: 'fault',
      header: 'Last Fault',
      sortValue: (ch) => ch.connectors?.find((connector) => connector.status === 'Faulted')?.lastStatusUpdate || '',
      render: (ch) => {
        const latestFault = [...(ch.connectors || [])]
          .filter((connector) => connector.status === 'Faulted')
          .sort(
            (left, right) =>
              new Date(right.lastStatusUpdate).getTime() - new Date(left.lastStatusUpdate).getTime()
          )[0];
        return (
          <div className="max-w-40 text-xs">
            {latestFault ? (
              <>
                <p className="truncate font-medium text-rose-600">
                  {latestFault.errorCode || latestFault.faultDescription || latestFault.portId}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {formatUtcDate(latestFault.lastStatusUpdate, timezone)}
                </p>
              </>
            ) : ch.status === 'Faulted' ? (
              <span className="text-rose-600">Charger fault reported</span>
            ) : (
              <span className="text-[var(--text-muted)]">—</span>
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (ch) => ch.status,
      render: (ch) => <StatusBadge status={ch.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (ch) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {can('chargers:control') && (
            <button
              type="button"
              title="Remote Reset"
              onClick={() => remoteMutation.mutate({ id: ch._id, action: 'Reset' })}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-teal-600 cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}
          {can('chargers:manage') && (
            <button
              type="button"
              title="Delete Charger"
              onClick={() => setDeleteTarget(ch)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Chargers, EVSEs & Connectors"
        description="Distinct management of physical EVSE units, charger controllers, OCPP versions, and individual charging ports."
        actions={
          can('chargers:manage') && (
            <Button
              onClick={() => {
                const firstLoc = locationsQuery.data?.data?.[0]?._id || '';
                setForm((f) => ({ ...f, locationId: f.locationId || firstLoc }));
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" /> Provision Charger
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
            placeholder="Search charger ID, name, serial, OEM..."
            className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
        <Select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            resetPage();
          }}
          className="w-36"
        >
          <option value="">AC & DC</option>
          <option value="DC">DC Fast</option>
          <option value="AC">AC Level 2</option>
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            resetPage();
          }}
          className="w-40"
        >
          <option value="">All Statuses</option>
          <option value="Online">Online</option>
          <option value="Offline">Offline</option>
          <option value="Faulted">Faulted</option>
          <option value="Maintenance">Maintenance</option>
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
        onRowClick={(ch) => setDrawerCharger(ch)}
      />

      {/* Provision Charger Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Provision New EV Charger"
        description="Automatically creates distinct EVSE and Connector records per port."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Location / Site"
              required
              value={form.locationId}
              onChange={(e) => setForm({ ...form, locationId: e.target.value })}
            >
              {(locationsQuery.data?.data || []).map((loc: any) => (
                <option key={loc._id} value={loc._id}>
                  {loc.name} ({loc.siteId})
                </option>
              ))}
            </Select>
            <Input
              label="Charger ID"
              required
              value={form.chargerId}
              onChange={(e) => setForm({ ...form, chargerId: e.target.value.toUpperCase() })}
              placeholder="VC-BLR-DC150-09"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Charger Display Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Koramangala DC 150"
            />
            <Input
              label="Serial Number"
              required
              value={form.serialNumber}
              onChange={(e) => setForm({ ...form, serialNumber: e.target.value })}
              placeholder="SN-ABB-88291"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              label="Manufacturer"
              required
              value={form.manufacturer}
              onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
            />
            <Input
              label="Model"
              required
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
            />
            <Select
              label="OCPP Version"
              value={form.ocppVersion}
              onChange={(e) => setForm({ ...form, ocppVersion: e.target.value })}
            >
              <option value="2.0.1">OCPP 2.0.1</option>
              <option value="1.6J">OCPP 1.6J</option>
            </Select>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <Select
              label="Charger Type"
              value={form.chargerType}
              onChange={(e) => {
                const chargerType = e.target.value as keyof typeof POWER_RATINGS;
                setForm({
                  ...form,
                  chargerType,
                  maxPowerKw: chargerType === 'AC' ? 22 : 150,
                  maxVoltage: chargerType === 'AC' ? 400 : 920,
                  maxCurrent: chargerType === 'AC' ? 63 : 375,
                  defaultConnectorStandard: CONNECTOR_STANDARDS[chargerType][0],
                });
              }}
            >
              <option value="DC">DC</option>
              <option value="AC">AC</option>
            </Select>
            <Select
              label="Max Power (kW)"
              value={form.maxPowerKw}
              onChange={(e) => setForm({ ...form, maxPowerKw: Number(e.target.value) })}
            >
              {powerRatings.map((kw) => (
                <option key={kw} value={kw}>
                  {kw} kW
                </option>
              ))}
            </Select>
            <Input
              label="Ports"
              type="number"
              min={1}
              max={8}
              value={form.portCount}
              onChange={(e) => setForm({ ...form, portCount: Number(e.target.value) })}
            />
            <Select
              label="Connector Standard"
              value={form.defaultConnectorStandard}
              onChange={(e) => setForm({ ...form, defaultConnectorStandard: e.target.value })}
            >
              {connectorStandards.map((standard) => (
                <option key={standard} value={standard}>
                  {standard}
                </option>
              ))}
            </Select>
          </div>

          {createMutation.isError && (
            <p className="text-xs text-rose-500">{(createMutation.error as Error).message}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Create Charger
            </Button>
          </div>
        </form>
      </Modal>

      {/* Charger Hierarchy Drawer: Charger -> EVSEs -> Connectors */}
      <Drawer
        open={Boolean(drawerCharger)}
        onClose={() => setDrawerCharger(null)}
        title={drawerCharger?.name || ''}
        subtitle={drawerCharger ? `${drawerCharger.chargerId} • S/N ${drawerCharger.serialNumber}` : ''}
      >
        {drawerCharger && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <StatusBadge status={drawerCharger.status} />
              {can('chargers:control') && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    loading={remoteMutation.isPending}
                    onClick={() => remoteMutation.mutate({ id: drawerCharger._id, action: 'Reset' })}
                  >
                    <RotateCw className="h-3.5 w-3.5" /> Remote Reset
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      remoteMutation.mutate({
                        id: drawerCharger._id,
                        action: 'ChangeAvailability',
                        status: drawerCharger.status === 'Online' ? 'Maintenance' : 'Online',
                      })
                    }
                  >
                    {drawerCharger.status === 'Online' ? 'Set Maintenance' : 'Set Online'}
                  </Button>
                </div>
              )}
            </div>

            {drawerCharger.ocppCapabilities?.transportMode === 'sandbox_simulation' && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                Transport mode: <strong>Sandbox Simulation</strong> (OCPP {drawerCharger.ocppVersion}{' '}
                adapter ready for external WS gateway).
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-subtle)] p-4 text-xs">
              <div>
                <p className="text-[var(--text-muted)]">Specs</p>
                <p className="font-medium">
                  {drawerCharger.chargerType} {drawerCharger.maxPowerKw} kW ({drawerCharger.maxVoltage}V /{' '}
                  {drawerCharger.maxCurrent}A)
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Connectivity & Firmware</p>
                <p className="font-medium">
                  {drawerCharger.networkConnectivity} &bull; {drawerCharger.firmwareVersion}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                EVSE Units ({drawerCharger.evses?.length || 0})
              </h4>
              <div className="space-y-2">
                {(drawerCharger.evses || []).map((evse) => (
                  <div
                    key={evse._id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-medium">{evse.evseId}</span>
                      <span className="ml-2 text-[var(--text-muted)]">Meter: {evse.meterSerial}</span>
                    </div>
                    <StatusBadge status={evse.status} />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Connectors / Ports ({drawerCharger.connectors?.length || 0})
              </h4>
              <div className="space-y-2">
                {(drawerCharger.connectors || []).map((conn) => (
                  <div
                    key={conn._id}
                    className="rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-mono font-semibold">{conn.portId}</p>
                      <StatusBadge status={conn.status} />
                    </div>
                    <p className="mt-1 text-[var(--text-muted)]">
                      {conn.standard} ({conn.powerType}) &bull; {conn.maxPowerKw} kW &bull;{' '}
                      {conn.maxVoltage}V / {conn.maxCurrent}A
                    </p>
                    {conn.faultDescription && (
                      <p className="mt-1 text-rose-500">
                        {conn.errorCode}: {conn.faultDescription}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget._id)}
        title="Delete Charger"
        description={`Delete charger '${deleteTarget?.name}' along with its EVSEs and Connectors?`}
        confirmText="Delete Charger"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
