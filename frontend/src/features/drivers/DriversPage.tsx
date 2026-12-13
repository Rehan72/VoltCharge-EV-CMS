import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Plus, Search, Car } from 'lucide-react';
import { fleetService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagination } from '@/hooks/usePagination';
import { useSearchParamState } from '@/hooks/useSearchParamState';
import { formatCurrency } from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';

export function DriversPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const { page, limit, setPage, resetPage } = usePagination(10);

  const [search, setSearch] = useSearchParamState();
  const debouncedSearch = useDebounce(search);
  const [tab, setTab] = useState<'drivers' | 'vehicles' | 'rfid'>('drivers');

  const [driverModal, setDriverModal] = useState(false);
  const [rfidModal, setRfidModal] = useState(false);
  const [vehicleModal, setVehicleModal] = useState(false);

  const [driverForm, setDriverForm] = useState({
    name: '',
    email: '',
    phone: '',
    fleetId: '',
    membershipTier: 'Standard',
  });

  const [rfidForm, setRfidForm] = useState({
    uid: '',
    cardNumber: '',
    label: '',
    driverId: '',
  });

  const [vehicleForm, setVehicleForm] = useState({
    driverId: '',
    make: '',
    model: '',
    licensePlate: '',
    batteryCapacityKwh: 50,
  });

  const driversQuery = useQuery({
    queryKey: ['drivers', page, limit, debouncedSearch],
    queryFn: () => fleetService.listDrivers({ page, limit, search: debouncedSearch || undefined }),
  });

  const fleetsQuery = useQuery({
    queryKey: ['fleets', 'dropdown'],
    queryFn: () => fleetService.listFleets({ limit: 100 }),
  });

  const vehiclesQuery = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => fleetService.listVehicles(),
    enabled: tab === 'vehicles',
  });

  const rfidQuery = useQuery({
    queryKey: ['rfid-cards'],
    queryFn: () => fleetService.listRfidCards(),
    enabled: tab === 'rfid',
  });

  const createDriver = useMutation({
    mutationFn: (p: Record<string, unknown>) => fleetService.createDriver(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      setDriverModal(false);
    },
  });

  const createRfid = useMutation({
    mutationFn: (p: Record<string, unknown>) => fleetService.createRfidCard(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['rfid-cards'] });
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      setRfidModal(false);
    },
  });

  const createVehicle = useMutation({
    mutationFn: (p: Record<string, unknown>) => fleetService.createVehicle(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      setVehicleModal(false);
    },
  });

  const driverCols: Column<any>[] = [
    {
      key: 'name',
      header: 'Driver',
      sortValue: (d) => d.name || '',
      render: (d) => (
        <div>
          <p className="font-medium">{d.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            {d.driverCode} &bull; {d.email}
          </p>
        </div>
      ),
    },
    {
      key: 'fleet',
      header: 'Fleet & Tier',
      sortValue: (d) => d.fleetId?.name || '',
      render: (d) => (
        <div className="text-xs">
          <p>{d.fleetId?.name || 'Independent'}</p>
          <Badge variant="teal">{d.membershipTier}</Badge>
        </div>
      ),
    },
    {
      key: 'assets',
      header: 'Vehicles & RFID',
      sortValue: (d) => d.vehicles?.length || 0,
      render: (d) => (
        <div className="text-xs text-[var(--text-muted)]">
          {d.vehicles?.length || 0} vehicles &bull; {d.rfidCards?.length || 0} RFID tags
        </div>
      ),
    },
    {
      key: 'wallet',
      header: 'Wallet Balance',
      sortValue: (d) => d.wallet?.balance ?? 0,
      render: (d) => (
        <span className="font-mono text-xs font-semibold">
          {d.wallet ? formatCurrency(d.wallet.balance, d.wallet.currency) : '—'}
        </span>
      ),
    },
    {
      key: 'usage',
      header: 'Activity',
      sortValue: (d) => d.totalSessions || 0,
      render: (d) => (
        <span className="text-xs tabular-nums">
          {d.totalSessions || 0} sessions &bull; {(d.totalEnergyKwh || 0).toFixed(1)} kWh
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (d) => d.status || '',
      render: (d) => <StatusBadge status={d.status} />,
    },
  ];

  const vehicleCols: Column<any>[] = [
    {
      key: 'model',
      header: 'EV Model',
      sortValue: (v) => `${v.make || ''} ${v.model || ''}`,
      render: (v) => (
        <div>
          <p className="font-medium">{v.make} {v.model} ({v.year})</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">{v.licensePlate}</p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Assigned Driver',
      sortValue: (v) => v.driverId?.name || '',
      render: (v) => <span className="text-xs">{v.driverId?.name || '—'}</span>,
    },
    {
      key: 'battery',
      header: 'Battery & Max Power',
      sortValue: (v) => v.batteryCapacityKwh ?? 0,
      render: (v) => (
        <span className="text-xs font-mono">
          {v.batteryCapacityKwh} kWh &bull; DC {v.maxDcPowerKw} kW
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (v) => v.status || '',
      render: (v) => <StatusBadge status={v.status} />,
    },
  ];

  const rfidCols: Column<any>[] = [
    {
      key: 'card',
      header: 'RFID Card',
      sortValue: (r) => r.cardNumber || '',
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-xs">{r.cardNumber}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">UID: {r.uid}</p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver',
      sortValue: (r) => r.driverId?.name || '',
      render: (r) => <span className="text-xs">{r.driverId?.name || 'Unassigned'}</span>,
    },
    {
      key: 'label',
      header: 'Label',
      sortValue: (r) => r.label || '',
      render: (r) => <span className="text-xs">{r.label || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status || '',
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Drivers, Vehicles & RFID Cards"
        description="Manage EV drivers, vehicle registrations, RFID card assignments, and prepaid wallet balances."
        actions={
          can('drivers:manage') && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setVehicleModal(true)}>
                <Car className="h-4 w-4" /> Register EV
              </Button>
              <Button variant="outline" onClick={() => setRfidModal(true)}>
                <CreditCard className="h-4 w-4" /> Issue RFID
              </Button>
              <Button onClick={() => setDriverModal(true)}>
                <Plus className="h-4 w-4" /> Add Driver
              </Button>
            </div>
          )
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {(['drivers', 'vehicles', 'rfid'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize cursor-pointer ${
                tab === t
                  ? 'bg-teal-600 text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t === 'rfid' ? 'RFID Cards' : t}
            </button>
          ))}
        </div>

        {tab === 'drivers' && (
          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                resetPage();
              }}
              placeholder="Search drivers..."
              className="h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {tab === 'drivers' && (
        <DataTable
          columns={driverCols}
          data={driversQuery.data?.data || []}
          loading={driversQuery.isLoading}
          meta={driversQuery.data?.meta}
          onPageChange={setPage}
        />
      )}
      {tab === 'vehicles' && (
        <DataTable columns={vehicleCols} data={vehiclesQuery.data || []} loading={vehiclesQuery.isLoading} />
      )}
      {tab === 'rfid' && (
        <DataTable columns={rfidCols} data={rfidQuery.data || []} loading={rfidQuery.isLoading} />
      )}

      {/* Add Driver Modal */}
      <Modal open={driverModal} onClose={() => setDriverModal(false)} title="Add Driver">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDriver.mutate({
              ...driverForm,
              fleetId: driverForm.fleetId || null,
            });
          }}
          className="space-y-4"
        >
          <Input
            label="Full Name"
            required
            value={driverForm.name}
            onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Email"
              type="email"
              required
              value={driverForm.email}
              onChange={(e) => setDriverForm({ ...driverForm, email: e.target.value })}
            />
            <Input
              label="Phone"
              required
              value={driverForm.phone}
              onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Fleet (Optional)"
              value={driverForm.fleetId}
              onChange={(e) => setDriverForm({ ...driverForm, fleetId: e.target.value })}
            >
              <option value="">Independent</option>
              {(fleetsQuery.data?.data || []).map((f: any) => (
                <option key={f._id} value={f._id}>
                  {f.name}
                </option>
              ))}
            </Select>
            <Select
              label="Membership Tier"
              value={driverForm.membershipTier}
              onChange={(e) => setDriverForm({ ...driverForm, membershipTier: e.target.value })}
            >
              <option value="Standard">Standard</option>
              <option value="Silver">Silver</option>
              <option value="Gold">Gold</option>
              <option value="Enterprise">Enterprise</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDriverModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createDriver.isPending}>
              Create Driver
            </Button>
          </div>
        </form>
      </Modal>

      {/* Register Vehicle Modal */}
      <Modal open={vehicleModal} onClose={() => setVehicleModal(false)} title="Register EV Vehicle">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createVehicle.mutate({
              ...vehicleForm,
              driverId: vehicleForm.driverId || driversQuery.data?.data?.[0]?._id,
              batteryCapacityKwh: Number(vehicleForm.batteryCapacityKwh),
              supportedConnectors: ['CCS2', 'Type 2'],
            });
          }}
          className="space-y-4"
        >
          <Select
            label="Driver"
            value={vehicleForm.driverId || driversQuery.data?.data?.[0]?._id || ''}
            onChange={(e) => setVehicleForm({ ...vehicleForm, driverId: e.target.value })}
          >
            {(driversQuery.data?.data || []).map((d: any) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.driverCode})
              </option>
            ))}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Make"
              required
              value={vehicleForm.make}
              onChange={(e) => setVehicleForm({ ...vehicleForm, make: e.target.value })}
              placeholder="Tata"
            />
            <Input
              label="Model"
              required
              value={vehicleForm.model}
              onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
              placeholder="Curvv EV"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="License Plate"
              required
              value={vehicleForm.licensePlate}
              onChange={(e) => setVehicleForm({ ...vehicleForm, licensePlate: e.target.value.toUpperCase() })}
              placeholder="KA-01-EV-1010"
            />
            <Input
              label="Battery Capacity (kWh)"
              type="number"
              value={vehicleForm.batteryCapacityKwh}
              onChange={(e) => setVehicleForm({ ...vehicleForm, batteryCapacityKwh: Number(e.target.value) })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setVehicleModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createVehicle.isPending}>
              Register Vehicle
            </Button>
          </div>
        </form>
      </Modal>

      {/* Issue RFID Modal */}
      <Modal open={rfidModal} onClose={() => setRfidModal(false)} title="Issue RFID Card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRfid.mutate({
              ...rfidForm,
              driverId: rfidForm.driverId || driversQuery.data?.data?.[0]?._id,
            });
          }}
          className="space-y-4"
        >
          <Select
            label="Assign to Driver"
            value={rfidForm.driverId || driversQuery.data?.data?.[0]?._id || ''}
            onChange={(e) => setRfidForm({ ...rfidForm, driverId: e.target.value })}
          >
            {(driversQuery.data?.data || []).map((d: any) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.driverCode})
              </option>
            ))}
          </Select>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="RFID Hardware UID"
              required
              value={rfidForm.uid}
              onChange={(e) => setRfidForm({ ...rfidForm, uid: e.target.value.toUpperCase() })}
              placeholder="E00401509A8822F9"
            />
            <Input
              label="Card Number"
              required
              value={rfidForm.cardNumber}
              onChange={(e) => setRfidForm({ ...rfidForm, cardNumber: e.target.value })}
              placeholder="VC-RFID-9005"
            />
          </div>
          <Input
            label="Label"
            value={rfidForm.label}
            onChange={(e) => setRfidForm({ ...rfidForm, label: e.target.value })}
            placeholder="Primary Fleet Tag"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRfidModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createRfid.isPending}>
              Issue Card
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
