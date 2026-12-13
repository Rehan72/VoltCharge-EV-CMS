import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Sun, Zap, Wrench } from 'lucide-react';
import { infrastructureService, operationsService } from '@/services/apiServices';
import { useAppSelector, useAuth } from '@/hooks/useAuth';
import { formatUtcDate } from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { KpiCard } from '@/components/common/KpiCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export function MaintenancePage() {
  const { can } = useAuth();
  const timezone = useAppSelector((s) => s.ui.timezone);
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'tickets' | 'workOrders' | 'energy'>('tickets');
  const [ticketModal, setTicketModal] = useState(false);
  const [ticketForm, setTicketForm] = useState({
    chargerId: '',
    title: '',
    description: '',
    category: 'Hardware',
    priority: 'High',
  });

  const ticketsQuery = useQuery({
    queryKey: ['maintenance', 'tickets'],
    queryFn: () => operationsService.listTickets({ limit: 50 }),
  });

  const workOrdersQuery = useQuery({
    queryKey: ['maintenance', 'work-orders'],
    queryFn: operationsService.listWorkOrders,
  });

  const energyQuery = useQuery({
    queryKey: ['energy'],
    queryFn: () => operationsService.getEnergyOverview(),
  });

  const chargersQuery = useQuery({
    queryKey: ['chargers', 'dropdown'],
    queryFn: () => infrastructureService.listChargers({ limit: 100 }),
    enabled: ticketModal,
  });

  const createTicket = useMutation({
    mutationFn: (p: Record<string, unknown>) => operationsService.createTicket(p),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenance'] });
      queryClient.invalidateQueries({ queryKey: ['chargers'] });
      setTicketModal(false);
    },
  });

  const resolveTicket = useMutation({
    mutationFn: (id: string) => operationsService.updateTicket(id, { status: 'Resolved' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenance'] }),
  });

  const ticketCols: Column<any>[] = [
    {
      key: 'num',
      header: 'Ticket',
      sortValue: (t) => t.ticketNumber || '',
      render: (t) => (
        <div>
          <p className="font-mono text-xs font-semibold">{t.ticketNumber}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{t.category}</p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Fault / Incident',
      sortValue: (t) => t.title || '',
      render: (t) => (
        <div className="max-w-xs">
          <p className="text-xs font-medium">{t.title}</p>
          <p className="text-[11px] text-[var(--text-muted)] truncate">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'charger',
      header: 'Charger & Location',
      sortValue: (t) => t.chargerId?.name || '',
      render: (t) => (
        <div className="text-xs">
          <p>{t.chargerId?.name}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{t.locationId?.name}</p>
        </div>
      ),
    },
    {
      key: 'priority',
      header: 'Priority',
      sortValue: (t) => t.priority || '',
      render: (t) => <StatusBadge status={t.priority} />,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (t) => t.status || '',
      render: (t) => <StatusBadge status={t.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) =>
        ['Open', 'InProgress'].includes(t.status) && can('maintenance:manage') ? (
          <Button size="sm" variant="outline" onClick={() => resolveTicket.mutate(t._id)}>
            Resolve
          </Button>
        ) : null,
    },
  ];

  const woCols: Column<any>[] = [
    {
      key: 'num',
      header: 'Work Order',
      sortValue: (w) => w.workOrderNumber || '',
      render: (w) => <span className="font-mono text-xs font-semibold">{w.workOrderNumber}</span>,
    },
    {
      key: 'title',
      header: 'Task',
      sortValue: (w) => w.title || '',
      render: (w) => (
        <div className="text-xs">
          <p className="font-medium">{w.title}</p>
          <p className="text-[11px] text-[var(--text-muted)]">Tech: {w.technicianName}</p>
        </div>
      ),
    },
    {
      key: 'charger',
      header: 'Charger',
      sortValue: (w) => w.chargerId?.chargerId || '',
      render: (w) => <span className="text-xs">{w.chargerId?.chargerId}</span>,
    },
    {
      key: 'sched',
      header: 'Scheduled',
      sortValue: (w) => w.scheduledDate ? new Date(w.scheduledDate) : null,
      render: (w) => <span className="text-xs">{formatUtcDate(w.scheduledDate, timezone)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (w) => w.status || '',
      render: (w) => <StatusBadge status={w.status} />,
    },
  ];

  const energySummary = energyQuery.data?.summary || {};
  const energyReadings = (energyQuery.data?.readings || []).map((r: any) => ({
    time: formatUtcDate(r.timestamp, timezone),
    activePowerKw: r.activePowerKw,
    gridImportKw: r.gridImportKw,
    solarGenerationKw: r.solarGenerationKw,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Maintenance, Faults & Power Management"
        description="Track charger incidents, technician work orders, SLA downtime, and grid vs solar load balancing."
        actions={
          can('maintenance:manage') && (
            <Button onClick={() => setTicketModal(true)}>
              <Plus className="h-4 w-4" /> Report Fault Ticket
            </Button>
          )
        }
      />

      <div className="flex gap-1 w-fit rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        {[
          { id: 'tickets', label: 'Fault Tickets' },
          { id: 'workOrders', label: 'Work Orders' },
          { id: 'energy', label: 'Energy & Load Balancing' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === t.id
                ? 'bg-teal-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tickets' && (
        <DataTable
          columns={ticketCols}
          data={ticketsQuery.data?.data || []}
          loading={ticketsQuery.isLoading}
        />
      )}

      {tab === 'workOrders' && (
        <DataTable
          columns={woCols}
          data={workOrdersQuery.data || []}
          loading={workOrdersQuery.isLoading}
        />
      )}

      {tab === 'energy' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              title="Cumulative Active Power"
              value={`${energySummary.currentActivePowerKw ?? 0} kW`}
              icon={<Zap className="h-4 w-4" />}
            />
            <KpiCard
              title="Grid Import"
              value={`${energySummary.totalGridImportKw ?? 0} kW`}
              icon={<Wrench className="h-4 w-4" />}
              accent="amber"
            />
            <KpiCard
              title="Solar Generation"
              value={`${energySummary.totalSolarKw ?? 0} kW`}
              icon={<Sun className="h-4 w-4" />}
              accent="emerald"
            />
            <KpiCard
              title="Renewable Share"
              value={`${energySummary.renewableSharePercent ?? 0}%`}
              icon={<Sun className="h-4 w-4" />}
              accent="teal"
            />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Grid Import vs Solar EV Load Profile (kW)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={energyReadings}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="time" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <Tooltip />
                    <Area
                      type="monotone"
                      dataKey="activePowerKw"
                      name="Total EV Load (kW)"
                      stroke="#0d9488"
                      fill="#0d9488"
                      fillOpacity={0.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="solarGenerationKw"
                      name="Solar (kW)"
                      stroke="#10b981"
                      fill="#10b981"
                      fillOpacity={0.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Modal open={ticketModal} onClose={() => setTicketModal(false)} title="Create Maintenance Ticket">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const chId = ticketForm.chargerId || chargersQuery.data?.data?.[0]?._id;
            const ch = (chargersQuery.data?.data || []).find((c: any) => c._id === chId);
            createTicket.mutate({
              ...ticketForm,
              chargerId: chId,
              locationId: ch?.locationId?._id || ch?.locationId,
            });
          }}
          className="space-y-4"
        >
          <Select
            label="Affected Charger"
            value={ticketForm.chargerId || chargersQuery.data?.data?.[0]?._id || ''}
            onChange={(e) => setTicketForm({ ...ticketForm, chargerId: e.target.value })}
          >
            {(chargersQuery.data?.data || []).map((c: any) => (
              <option key={c._id} value={c._id}>
                {c.name} ({c.chargerId})
              </option>
            ))}
          </Select>
          <Input
            label="Issue Title"
            required
            value={ticketForm.title}
            onChange={(e) => setTicketForm({ ...ticketForm, title: e.target.value })}
          />
          <Input
            label="Description"
            required
            value={ticketForm.description}
            onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Category"
              value={ticketForm.category}
              onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
            >
              <option value="Hardware">Hardware</option>
              <option value="Firmware">Firmware</option>
              <option value="Network">Network</option>
              <option value="Connector">Connector</option>
              <option value="Preventive">Preventive</option>
            </Select>
            <Select
              label="Priority"
              value={ticketForm.priority}
              onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
            >
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setTicketModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createTicket.isPending}>
              Submit Ticket
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
