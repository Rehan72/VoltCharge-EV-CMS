import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { pricingService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';

const COMPONENTS = ['Energy', 'Time', 'SessionFee', 'Parking', 'Idle', 'ServiceCharge', 'Subtotal'];
const blank = {
  name: '',
  code: '',
  taxType: 'Custom',
  ratePercent: '0',
  taxInclusive: false,
  appliesTo: [] as string[],
  priority: '100',
  effectiveFrom: '',
  effectiveTo: '',
  status: 'Active',
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

function toLocal(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function TaxConfigurationPage() {
  const { can } = useAuth();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(blank);
  const taxesQuery = useQuery({ queryKey: ['tax-configurations'], queryFn: pricingService.listTaxConfigurations });
  const taxes = taxesQuery.data || [];
  const refresh = () => client.invalidateQueries({ queryKey: ['tax-configurations'] });
  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => editing
      ? pricingService.updateTaxConfiguration(editing._id, payload)
      : pricingService.createTaxConfiguration(payload),
    onSuccess: () => { refresh(); setOpen(false); setEditing(null); },
  });
  const deleteMutation = useMutation({ mutationFn: pricingService.deleteTaxConfiguration, onSuccess: refresh });
  const openNew = () => {
    setEditing(null);
    setForm({ ...blank, effectiveFrom: toLocal(new Date().toISOString()) });
    saveMutation.reset();
    setOpen(true);
  };
  const openEdit = (tax: any) => {
    setEditing(tax);
    setForm({
      name: tax.name,
      code: tax.code,
      taxType: tax.taxType,
      ratePercent: String(tax.ratePercent),
      taxInclusive: Boolean(tax.taxInclusive),
      appliesTo: tax.appliesTo || [],
      priority: String(tax.priority ?? 100),
      effectiveFrom: toLocal(tax.effectiveFrom),
      effectiveTo: toLocal(tax.effectiveTo),
      status: tax.status,
    });
    saveMutation.reset();
    setOpen(true);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const dateValue = (value: string) => value ? new Date(value).toISOString() : null;
    saveMutation.mutate({
      ...form,
      ratePercent: Number(form.ratePercent),
      priority: Number(form.priority),
      effectiveFrom: dateValue(form.effectiveFrom),
      effectiveTo: dateValue(form.effectiveTo),
    });
  };
  const toggleComponent = (component: string, checked: boolean) => setForm((current) => ({
    ...current,
    appliesTo: checked
      ? [...current.appliesTo, component]
      : current.appliesTo.filter((item) => item !== component),
  }));
  if (taxesQuery.isError) return <ErrorState message={message(taxesQuery.error)} onRetry={() => taxesQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Tax Configuration" description="Configure organization-specific GST, VAT, service tax, and local tax rates. No global country rate is assumed." actions={can('tariffs:manage') && <Button onClick={openNew}><Plus className="h-4 w-4" /> Add tax</Button>} />
      {taxes.length === 0 ? <EmptyState title="No tax configurations" description="Add a configured tax and attach it to the relevant tariff plans." /> : (
        <div className="grid gap-3 lg:grid-cols-2">
          {taxes.map((tax: any) => (
            <Card key={tax._id}>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2"><ReceiptText className="h-4 w-4 text-teal-600" />{tax.name}</CardTitle>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{tax.code} · priority {tax.priority}</p>
                </div>
                <Badge variant={tax.status === 'Active' ? 'teal' : 'neutral'}>{tax.status}</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-2xl font-semibold">{tax.ratePercent}% <span className="text-sm font-normal text-[var(--text-muted)]">{tax.taxType}</span></p>
                  <p className="text-xs text-[var(--text-muted)]">{tax.taxInclusive ? 'Included in prices' : 'Added to taxable amount'}</p>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Applies to: {tax.appliesTo?.length ? tax.appliesTo.join(', ') : 'all tariff components'} · Effective {new Date(tax.effectiveFrom).toLocaleDateString()} – {tax.effectiveTo ? new Date(tax.effectiveTo).toLocaleDateString() : 'open-ended'}
                </p>
                {can('tariffs:manage') && <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <Button size="sm" variant="outline" onClick={() => openEdit(tax)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                  <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(tax._id)} aria-label={`Delete ${tax.name}`}><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button>
                </div>}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {(saveMutation.isError || deleteMutation.isError) && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error || deleteMutation.error)}</p>}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit tax configuration' : 'Add tax configuration'}>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Tax name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Tax ID" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            <Select label="Tax type" value={form.taxType} onChange={(e) => setForm({ ...form, taxType: e.target.value })}><option>GST</option><option>VAT</option><option>ServiceTax</option><option>Custom</option></Select>
            <Input label="Rate (%)" type="number" min="0" max="100" step="0.001" required value={form.ratePercent} onChange={(e) => setForm({ ...form, ratePercent: e.target.value })} />
            <Input label="Effective from" type="datetime-local" required value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            <Input label="Effective to" type="datetime-local" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
            <Input label="Priority" type="number" min="0" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
            <Select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Active</option><option>Inactive</option><option>Scheduled</option></Select>
          </div>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.taxInclusive} onChange={(e) => setForm({ ...form, taxInclusive: e.target.checked })} />Tax is included in displayed prices</label>
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Apply to (empty means all components)</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {COMPONENTS.map((component) => <label key={component} className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={form.appliesTo.includes(component)} onChange={(e) => toggleComponent(component, e.target.checked)} />{component}
              </label>)}
            </div>
          </fieldset>
          {saveMutation.isError && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error)}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={saveMutation.isPending}>{editing ? 'Save changes' : 'Create tax'}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
