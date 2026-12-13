import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { tariffService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { ErrorState, PageHeader, EmptyState } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Primitives';

const DAYS = [
  ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun'],
];

const emptyRule = {
  tariffId: '',
  name: '',
  dayType: 'All',
  daysOfWeek: [] as number[],
  startTime: '00:00',
  endTime: '06:00',
  timezone: 'Asia/Kolkata',
  effectiveFrom: '',
  effectiveTo: '',
  holidayDates: '',
  rateType: 'OffPeak',
  energyPricePerKwh: '',
  timePricePerMinute: '',
  multiplier: '1',
  priority: '100',
  isActive: true,
};

function toLocal(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

export function TimeOfUsePage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState(emptyRule);
  const tariffsQuery = useQuery({ queryKey: ['tariffs'], queryFn: () => tariffService.listTariffs({ limit: 100 }) });
  const tariffs = tariffsQuery.data?.data || [];
  const rules = tariffs.flatMap((tariff: any) => (tariff.rules || []).map((rule: any) => ({ ...rule, tariff })));
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['tariffs'] });
    queryClient.invalidateQueries({ queryKey: ['tariffs', 'overview'] });
  };
  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => editing
      ? tariffService.updateRule(editing._id, payload)
      : tariffService.createRule(payload),
    onSuccess: () => {
      invalidate();
      setOpen(false);
      setEditing(null);
    },
  });
  const deleteMutation = useMutation({ mutationFn: tariffService.deleteRule, onSuccess: invalidate });

  const openNew = () => {
    setEditing(null);
    saveMutation.reset();
    setForm({ ...emptyRule, tariffId: tariffs[0]?._id || '', effectiveFrom: toLocal(new Date().toISOString()) });
    setOpen(true);
  };
  const openEdit = (rule: any) => {
    setEditing(rule);
    saveMutation.reset();
    setForm({
      tariffId: rule.tariff._id,
      name: rule.name,
      dayType: rule.dayType,
      daysOfWeek: rule.daysOfWeek || [],
      startTime: rule.startTime,
      endTime: rule.endTime,
      timezone: rule.timezone || rule.tariff.timezone || 'UTC',
      effectiveFrom: toLocal(rule.effectiveFrom),
      effectiveTo: toLocal(rule.effectiveTo),
      holidayDates: (rule.holidayDates || []).join(','),
      rateType: rule.rateType,
      energyPricePerKwh: rule.energyPricePerKwh == null ? '' : String(rule.energyPricePerKwh),
      timePricePerMinute: rule.timePricePerMinute == null ? '' : String(rule.timePricePerMinute),
      multiplier: String(rule.multiplier || 1),
      priority: String(rule.priority ?? 100),
      isActive: rule.isActive,
    });
    setOpen(true);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const dateValue = (value: string) => value ? new Date(value).toISOString() : null;
    const { tariffId, holidayDates, ...rest } = form;
    const payload = {
      ...rest,
      ...(editing ? {} : { tariffId }),
      daysOfWeek: form.daysOfWeek,
      holidayDates: holidayDates.split(',').map((date) => date.trim()).filter(Boolean),
      effectiveFrom: dateValue(form.effectiveFrom),
      effectiveTo: dateValue(form.effectiveTo),
      energyPricePerKwh: form.energyPricePerKwh === '' ? undefined : Number(form.energyPricePerKwh),
      timePricePerMinute: form.timePricePerMinute === '' ? undefined : Number(form.timePricePerMinute),
      multiplier: Number(form.multiplier),
      priority: Number(form.priority),
    };
    saveMutation.mutate(payload);
  };

  if (tariffsQuery.isError) return <ErrorState message={message(tariffsQuery.error)} onRetry={() => tariffsQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Time-of-Use Pricing"
        description="Create timezone-aware peak, off-peak, weekday, weekend, and holiday windows."
        actions={can('tariffs:manage') && <Button onClick={openNew} disabled={!tariffs.length}><Plus className="h-4 w-4" /> Add time rule</Button>}
      />
      {rules.length === 0 ? (
        <EmptyState title="No time-of-use rules" description="Add a rule to override the base tariff for a specific time window." />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase text-[var(--text-muted)]">
                <tr>{['Rule', 'Tariff', 'Schedule', 'Rate', 'Priority', ''].map((head) => <th key={head} className="px-4 py-3">{head}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {rules.map((rule: any) => (
                  <tr key={rule._id}>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{rule.name}</td>
                    <td className="px-4 py-3">{rule.tariff.name} <span className="text-[var(--text-muted)]">({rule.tariff.code})</span></td>
                    <td className="px-4 py-3">{rule.dayType} · {rule.startTime}–{rule.endTime} · {rule.timezone || rule.tariff.timezone || 'UTC'}</td>
                    <td className="px-4 py-3"><Badge variant={rule.rateType === 'Peak' ? 'warning' : 'info'}>{rule.rateType}</Badge> ×{rule.multiplier}</td>
                    <td className="px-4 py-3 font-mono">{rule.priority}</td>
                    <td className="px-4 py-3 text-right">
                      {can('tariffs:manage') && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(rule)} aria-label={`Edit ${rule.name}`}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(rule._id)} aria-label={`Delete ${rule.name}`}><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
      {(saveMutation.isError || deleteMutation.isError) && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error || deleteMutation.error)}</p>}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Time-of-Use Rule' : 'Add Time-of-Use Rule'}>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            {!editing && (
              <Select label="Tariff plan" required value={form.tariffId} onChange={(e) => setForm({ ...form, tariffId: e.target.value })}>
                {tariffs.map((tariff: any) => <option key={tariff._id} value={tariff._id}>{tariff.name} · {tariff.status}</option>)}
              </Select>
            )}
            <Input label="Rule name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label="Rule type" value={form.rateType} onChange={(e) => setForm({ ...form, rateType: e.target.value })}>
              <option>Peak</option><option>OffPeak</option><option>Standard</option>
            </Select>
            <Select label="Day schedule" value={form.dayType} onChange={(e) => setForm({ ...form, dayType: e.target.value })}>
              <option>All</option><option>Weekday</option><option>Weekend</option><option>Holiday</option>
            </Select>
            <Input label="Start time" type="time" required value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} />
            <Input label="End time" type="time" required value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} />
            <Input label="Timezone" required value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
            <Input label="Priority (higher wins)" type="number" min="0" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
            <Input label="Effective from" type="datetime-local" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            <Input label="Effective to" type="datetime-local" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
            <Input label="Energy price override / kWh" type="number" min="0" step="0.01" value={form.energyPricePerKwh} onChange={(e) => setForm({ ...form, energyPricePerKwh: e.target.value })} />
            <Input label="Time price override / minute" type="number" min="0" step="0.01" value={form.timePricePerMinute} onChange={(e) => setForm({ ...form, timePricePerMinute: e.target.value })} />
            <Input label="Multiplier" type="number" min="0.1" max="10" step="0.01" value={form.multiplier} onChange={(e) => setForm({ ...form, multiplier: e.target.value })} />
            {form.dayType === 'Holiday' && <Input label="Holiday dates (YYYY-MM-DD, comma separated)" value={form.holidayDates} onChange={(e) => setForm({ ...form, holidayDates: e.target.value })} />}
          </div>
          <fieldset>
            <legend className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Days of week (optional override)</legend>
            <div className="flex flex-wrap gap-3">
              {DAYS.map(([day, label]) => (
                <label key={day} className="flex items-center gap-1.5 text-xs">
                  <input type="checkbox" checked={form.daysOfWeek.includes(Number(day))} onChange={(e) => setForm({
                    ...form,
                    daysOfWeek: e.target.checked
                      ? [...form.daysOfWeek, Number(day)]
                      : form.daysOfWeek.filter((value) => value !== Number(day)),
                  })} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            Rule active
          </label>
          {saveMutation.isError && <p role="alert" className="text-sm text-rose-600">{message(saveMutation.error)}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saveMutation.isPending}>{editing ? 'Save rule' : 'Create rule'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
