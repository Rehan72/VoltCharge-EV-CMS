import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { fleetService } from '@/services/apiServices';
import { useAppSelector, useAuth } from '@/hooks/useAuth';
import { formatCurrency, formatKwh } from '@/lib/formatters';
import { PageHeader } from '@/components/common/CommonBlocks';
import { DataTable, type Column } from '@/components/tables/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';

export function FleetsPage() {
  const { can } = useAuth();
  const currency = useAppSelector((s) => s.ui.currency);
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    companyName: '',
    contactName: '',
    contactEmail: '',
    billingCycle: 'Monthly',
    discountPercent: 10,
    monthlyBudget: 200000,
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['fleets'],
    queryFn: () => fleetService.listFleets({ limit: 50 }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => fleetService.createFleet(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['fleets'] });
      setCreateOpen(false);
    },
  });

  const columns: Column<any>[] = [
    {
      key: 'name',
      header: 'Fleet & Company',
      sortValue: (f) => f.name,
      render: (f) => (
        <div>
          <p className="font-medium">{f.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            {f.code} &bull; {f.companyName}
          </p>
        </div>
      ),
    },
    {
      key: 'assets',
      header: 'Drivers & EVs',
      sortValue: (f) => f.driverCount ?? 0,
      render: (f) => (
        <div className="text-xs">
          {f.driverCount} drivers &bull; {f.vehicleCount} EVs
        </div>
      ),
    },
    {
      key: 'billing',
      header: 'Billing & Discount',
      sortValue: (f) => f.billingCycle || '',
      render: (f) => (
        <div className="flex items-center gap-1.5 text-xs">
          <Badge variant="neutral">{f.billingCycle}</Badge>
          <Badge variant="teal">{f.discountPercent}% off</Badge>
        </div>
      ),
    },
    {
      key: 'analytics',
      header: 'Charging Analytics',
      sortValue: (f) => f.analytics?.totalEnergyKwh ?? 0,
      render: (f) => (
        <div className="text-xs tabular-nums">
          <p className="font-semibold">{formatKwh(f.analytics?.totalEnergyKwh)}</p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {formatCurrency(f.analytics?.totalSpend, currency)} ({f.analytics?.totalSessions} sessions)
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (f) => f.status,
      render: (f) => <StatusBadge status={f.status} />,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fleet Management"
        description="Manage commercial EV fleets, corporate discounts, monthly budgets, and fleet-wise charging consumption."
        actions={
          can('fleets:manage') && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" /> Onboard Fleet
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
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Onboard EV Fleet">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate({
              ...form,
              discountPercent: Number(form.discountPercent),
              monthlyBudget: Number(form.monthlyBudget),
            });
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Fleet Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              label="Fleet Code"
              required
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              placeholder="FLT-EVX"
            />
          </div>
          <Input
            label="Legal Company Name"
            required
            value={form.companyName}
            onChange={(e) => setForm({ ...form, companyName: e.target.value })}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Primary Contact"
              required
              value={form.contactName}
              onChange={(e) => setForm({ ...form, contactName: e.target.value })}
            />
            <Input
              label="Contact Email"
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Billing Cycle"
              value={form.billingCycle}
              onChange={(e) => setForm({ ...form, billingCycle: e.target.value })}
            >
              <option value="Monthly">Monthly</option>
              <option value="Weekly">Weekly</option>
              <option value="Prepaid">Prepaid</option>
            </Select>
            <Input
              label="Discount (%)"
              type="number"
              value={form.discountPercent}
              onChange={(e) => setForm({ ...form, discountPercent: Number(e.target.value) })}
            />
            <Input
              label="Monthly Budget"
              type="number"
              value={form.monthlyBudget}
              onChange={(e) => setForm({ ...form, monthlyBudget: Number(e.target.value) })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Create Fleet
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
