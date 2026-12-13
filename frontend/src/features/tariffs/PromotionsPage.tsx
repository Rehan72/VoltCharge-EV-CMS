import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Percent, Plus, Tag, Trash2 } from 'lucide-react';
import { pricingService, tariffService, infrastructureService, fleetService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency } from '@/lib/formatters';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';

const blank = {
  name: '',
  code: '',
  discountType: 'Percentage',
  value: '10',
  currency: 'INR',
  maxDiscountAmount: '',
  minimumTransactionAmount: '0',
  usageLimit: '',
  startsAt: '',
  expiresAt: '',
  locationIds: [] as string[],
  tariffIds: [] as string[],
  fleetIds: [] as string[],
  membershipTiers: '',
  status: 'Draft',
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

function toLocal(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function PromotionsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(blank);
  const promotionsQuery = useQuery({ queryKey: ['promotions'], queryFn: pricingService.listPromotions });
  const tariffsQuery = useQuery({ queryKey: ['tariffs'], queryFn: () => tariffService.listTariffs({ limit: 100 }) });
  const locationsQuery = useQuery({ queryKey: ['locations', 'pricing'], queryFn: () => infrastructureService.listLocations({ limit: 100 }) });
  const fleetsQuery = useQuery({ queryKey: ['fleets', 'pricing'], queryFn: () => fleetService.listFleets({ limit: 100 }) });
  const promotions = promotionsQuery.data || [];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['promotions'] });
  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => editing
      ? pricingService.updatePromotion(editing._id, payload)
      : pricingService.createPromotion(payload),
    onSuccess: () => { refresh(); setOpen(false); setEditing(null); },
  });
  const deleteMutation = useMutation({ mutationFn: pricingService.deletePromotion, onSuccess: refresh });
  const openNew = () => {
    setEditing(null);
    setForm({ ...blank, startsAt: toLocal(new Date().toISOString()) });
    saveMutation.reset();
    setOpen(true);
  };
  const openEdit = (promotion: any) => {
    setEditing(promotion);
    setForm({
      ...blank,
      name: promotion.name,
      code: promotion.code || '',
      discountType: promotion.discountType,
      value: String(promotion.value),
      currency: promotion.currency,
      maxDiscountAmount: promotion.maxDiscountAmount == null ? '' : String(promotion.maxDiscountAmount),
      minimumTransactionAmount: String(promotion.minimumTransactionAmount || 0),
      usageLimit: promotion.usageLimit == null ? '' : String(promotion.usageLimit),
      startsAt: toLocal(promotion.startsAt),
      expiresAt: toLocal(promotion.expiresAt),
      locationIds: promotion.locationIds.map(String),
      tariffIds: promotion.tariffIds.map(String),
      fleetIds: promotion.fleetIds.map(String),
      membershipTiers: (promotion.membershipTiers || []).join(','),
      status: promotion.status,
    });
    saveMutation.reset();
    setOpen(true);
  };
  const toggle = (field: 'locationIds' | 'tariffIds' | 'fleetIds', id: string, checked: boolean) => {
    setForm((current) => ({
      ...current,
      [field]: checked ? [...current[field], id] : current[field].filter((value) => value !== id),
    }));
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const dateValue = (value: string) => value ? new Date(value).toISOString() : null;
    saveMutation.mutate({
      name: form.name,
      code: form.code || null,
      discountType: form.discountType,
      value: Number(form.value),
      currency: form.currency,
      maxDiscountAmount: form.maxDiscountAmount === '' ? null : Number(form.maxDiscountAmount),
      minimumTransactionAmount: Number(form.minimumTransactionAmount),
      usageLimit: form.usageLimit === '' ? null : Number(form.usageLimit),
      startsAt: dateValue(form.startsAt),
      expiresAt: dateValue(form.expiresAt),
      locationIds: form.locationIds,
      tariffIds: form.tariffIds,
      fleetIds: form.fleetIds,
      membershipTiers: form.membershipTiers.split(',').map((item) => item.trim()).filter(Boolean),
      status: form.status,
    });
  };

  if (promotionsQuery.isError) return <ErrorState message={message(promotionsQuery.error)} onRetry={() => promotionsQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Promotions & Discounts" description="Manage promotional codes, fleet discounts, membership offers, and usage limits." actions={can('tariffs:manage') && <Button onClick={openNew}><Plus className="h-4 w-4" /> Create promotion</Button>} />
      {promotions.length === 0 ? (
        <EmptyState title="No promotions configured" description="Create a code or eligible fleet/membership offer to apply discounts in pricing estimates." />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {promotions.map((promotion: any) => (
            <Card key={promotion._id}>
              <CardHeader>
                <div className="min-w-0">
                  <CardTitle className="flex items-center gap-2"><Percent className="h-4 w-4 text-teal-600" />{promotion.name}</CardTitle>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{promotion.code || 'Automatic eligible offer'}</p>
                </div>
                <Badge variant={promotion.status === 'Active' ? 'teal' : 'neutral'}>{promotion.status}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-[var(--text-muted)]">Discount</p><p className="font-semibold">{promotion.discountType === 'Percentage' ? `${promotion.value}%` : formatCurrency(promotion.value, promotion.currency)}</p></div>
                  <div><p className="text-[var(--text-muted)]">Usage</p><p className="font-semibold">{promotion.usageCount}{promotion.usageLimit ? ` / ${promotion.usageLimit}` : ' · unlimited'}</p></div>
                  <div><p className="text-[var(--text-muted)]">Starts</p><p>{new Date(promotion.startsAt).toLocaleString()}</p></div>
                  <div><p className="text-[var(--text-muted)]">Expires</p><p>{promotion.expiresAt ? new Date(promotion.expiresAt).toLocaleString() : 'No expiry'}</p></div>
                </div>
                <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                  {can('tariffs:manage') && <>
                    <Button size="sm" variant="outline" onClick={() => openEdit(promotion)}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(promotion._id)} aria-label={`Delete ${promotion.name}`}><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button>
                  </>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {(saveMutation.isError || deleteMutation.isError) && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error || deleteMutation.error)}</p>}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit promotion' : 'Create promotion'}>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Promotion name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Promo code (optional for eligible automatic offers)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            <Select label="Discount type" value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })}><option>Percentage</option><option>FixedAmount</option></Select>
            <Input label={form.discountType === 'Percentage' ? 'Discount (%)' : 'Discount amount'} type="number" min="0" max={form.discountType === 'Percentage' ? '100' : undefined} step="0.01" value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
            <Select label="Currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>{['INR', 'AED', 'SAR', 'USD', 'EUR'].map((currency) => <option key={currency}>{currency}</option>)}</Select>
            <Input label="Maximum discount" type="number" min="0" step="0.01" value={form.maxDiscountAmount} onChange={(e) => setForm({ ...form, maxDiscountAmount: e.target.value })} />
            <Input label="Minimum transaction" type="number" min="0" step="0.01" value={form.minimumTransactionAmount} onChange={(e) => setForm({ ...form, minimumTransactionAmount: e.target.value })} />
            <Input label="Usage limit" type="number" min="1" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} placeholder="Unlimited" />
            <Input label="Starts at" type="datetime-local" required value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            <Input label="Expires at" type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} />
            <Input label="Membership tiers (comma separated)" value={form.membershipTiers} onChange={(e) => setForm({ ...form, membershipTiers: e.target.value })} placeholder="Gold, Enterprise" />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Draft</option><option>Active</option><option>Inactive</option></Select>
          </div>
          <MultiChoice title="Eligible locations" items={locationsQuery.data?.data || []} selected={form.locationIds} onToggle={(id, checked) => toggle('locationIds', id, checked)} label={(item) => item.name} />
          <MultiChoice title="Eligible tariffs" items={tariffsQuery.data?.data || []} selected={form.tariffIds} onToggle={(id, checked) => toggle('tariffIds', id, checked)} label={(item) => item.name} />
          <MultiChoice title="Eligible fleets" items={fleetsQuery.data?.data || []} selected={form.fleetIds} onToggle={(id, checked) => toggle('fleetIds', id, checked)} label={(item) => item.name} />
          {saveMutation.isError && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error)}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={saveMutation.isPending}>{editing ? 'Save changes' : 'Create promotion'}</Button></div>
        </form>
      </Modal>
    </div>
  );
}

function MultiChoice({
  title,
  items,
  selected,
  onToggle,
  label,
}: {
  title: string;
  items: any[];
  selected: string[];
  onToggle: (id: string, checked: boolean) => void;
  label: (item: any) => string;
}) {
  return (
    <fieldset className="rounded-lg border border-[var(--border-subtle)] p-3">
      <legend className="px-1 text-xs font-medium text-[var(--text-secondary)]">{title} (optional)</legend>
      {items.length === 0 ? <p className="text-[11px] text-[var(--text-muted)]">No eligible records available.</p> : (
        <div className="flex max-h-24 flex-wrap gap-x-4 gap-y-2 overflow-y-auto">
          {items.map((item) => <label key={item._id} className="flex items-center gap-1.5 text-xs">
            <input type="checkbox" checked={selected.includes(item._id)} onChange={(e) => onToggle(item._id, e.target.checked)} />{label(item)}
          </label>)}
        </div>
      )}
    </fieldset>
  );
}
