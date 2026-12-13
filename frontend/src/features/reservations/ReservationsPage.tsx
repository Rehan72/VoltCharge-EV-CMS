import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, XCircle } from 'lucide-react';
import { fleetService, infrastructureService, sessionService } from '@/services/apiServices';
import { useAppSelector, useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatUtcDate } from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { usePagination } from '@/hooks/usePagination';

export function ReservationsPage() {
  const { can } = useAuth();
  const timezone = useAppSelector((s) => s.ui.timezone);
  const queryClient = useQueryClient();
  const { page, limit, setPage } = usePagination(10);

  const [modalOpen, setModalOpen] = useState(false);
  const [connectorId, setConnectorId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [startTime, setStartTime] = useState(
    new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16)
  );
  const [endTime, setEndTime] = useState(
    new Date(Date.now() + 7200 * 1000).toISOString().slice(0, 16)
  );

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['reservations', page, limit],
    queryFn: () => sessionService.listReservations({ page, limit }),
  });

  const connectorsQuery = useQuery({
    queryKey: ['connectors', 'all'],
    queryFn: () => infrastructureService.listConnectors(),
    enabled: modalOpen,
  });

  const driversQuery = useQuery({
    queryKey: ['drivers', 'dropdown'],
    queryFn: () => fleetService.listDrivers({ limit: 100 }),
    enabled: modalOpen,
  });

  const bookMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => sessionService.bookReservation(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
      queryClient.invalidateQueries({ queryKey: ['connectors'] });
      setModalOpen(false);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => sessionService.cancelReservation(id, 'Cancelled from console'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reservations'] });
    },
  });

  const handleBook = (e: React.FormEvent) => {
    e.preventDefault();
    bookMutation.mutate({
      connectorId: connectorId || connectorsQuery.data?.[0]?._id,
      driverId: driverId || driversQuery.data?.data?.[0]?._id,
      startTime: new Date(startTime).toISOString(),
      endTime: new Date(endTime).toISOString(),
    });
  };

  const columns: Column<any>[] = [
    {
      key: 'code',
      header: 'Reservation',
      sortValue: (r) => r.reservationCode || '',
      render: (r) => <span className="font-mono text-xs font-semibold">{r.reservationCode}</span>,
    },
    {
      key: 'port',
      header: 'Location & Port',
      sortValue: (r) => r.locationId?.name || '',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium">{r.locationId?.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            {r.connectorId?.portId} ({r.connectorId?.standard})
          </p>
        </div>
      ),
    },
    {
      key: 'driver',
      header: 'Driver',
      sortValue: (r) => r.driverId?.name || '',
      render: (r) => <span className="text-xs">{r.driverId?.name}</span>,
    },
    {
      key: 'window',
      header: 'Reserved Window',
      sortValue: (r) => r.startTime ? new Date(r.startTime) : null,
      render: (r) => (
        <div className="text-xs">
          <p>{formatUtcDate(r.startTime, timezone)}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            to {formatUtcDate(r.endTime, timezone)}
          </p>
        </div>
      ),
    },
    {
      key: 'fee',
      header: 'Fee',
      sortValue: (r) => r.reservationFee ?? 0,
      render: (r) => <span className="font-mono text-xs">{formatCurrency(r.reservationFee, r.currency)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => r.status || '',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) =>
        ['Confirmed', 'Active'].includes(r.status) && can('reservations:manage') ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => cancelMutation.mutate(r._id)}
          >
            <XCircle className="h-3.5 w-3.5 text-rose-500" /> Cancel
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Booking & Reservations"
        description="Reserve available EV ports with conflict prevention, cancellation policy, and automatic timeout release."
        actions={
          can('reservations:manage') && (
            <Button onClick={() => setModalOpen(true)}>
              <CalendarPlus className="h-4 w-4" /> Reserve Port
            </Button>
          )
        }
      />

      <DataTable
        columns={columns}
        data={data?.data || []}
        loading={isLoading}
        error={isError ? (error as Error).message : null}
        onRetry={refetch}
        meta={data?.meta}
        onPageChange={setPage}
      />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Reserve Charging Port">
        <form onSubmit={handleBook} className="space-y-4">
          <Select
            label="Connector / Port"
            value={connectorId || connectorsQuery.data?.[0]?._id || ''}
            onChange={(e) => setConnectorId(e.target.value)}
          >
            {(connectorsQuery.data || []).map((cn: any) => (
              <option key={cn._id} value={cn._id}>
                {cn.portId} — {cn.locationId?.name} ({cn.standard}) [{cn.status}]
              </option>
            ))}
          </Select>

          <Select
            label="Driver"
            value={driverId || driversQuery.data?.data?.[0]?._id || ''}
            onChange={(e) => setDriverId(e.target.value)}
          >
            {(driversQuery.data?.data || []).map((d: any) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.driverCode})
              </option>
            ))}
          </Select>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Start Time"
              type="datetime-local"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <Input
              label="End Time"
              type="datetime-local"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>

          <p className="text-[11px] text-[var(--text-muted)]">
            Policy: Free cancellation up to 15 minutes before reservation start. Unclaimed reservations auto-release after 15 minutes.
          </p>

          {bookMutation.isError && (
            <p className="text-xs text-rose-500">{(bookMutation.error as Error).message}</p>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={bookMutation.isPending}>
              Confirm Reservation
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
