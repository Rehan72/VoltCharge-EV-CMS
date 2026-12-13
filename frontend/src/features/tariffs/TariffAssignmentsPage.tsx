import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import { pricingService, tariffService, infrastructureService, fleetService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency } from '@/lib/formatters';
import { ErrorState, PageHeader, EmptyState } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { StatusBadge } from '@/components/common/StatusBadge';
import type { TariffAssignmentItem } from '@/types';

const SCOPES = ['Organization', 'Location', 'Charger', 'EVSE', 'Connector', 'Fleet', 'Membership'] as const;
const emptyForm = {
  tariffId: '',
  scopeType: 'Organization',
  targetId: '',
  membershipTier: '',
  priority: '100',
  effectiveFrom: '',
  effectiveTo: '',
  status: 'Active',
};

function errText(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

function toLocal(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function TariffAssignmentsPage() {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<TariffAssignmentItem | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [connectorId, setConnectorId] = useState('');
  const assignmentsQuery = useQuery({ queryKey: ['tariff-assignments'], queryFn: pricingService.listAssignments });
  const tariffsQuery = useQuery({ queryKey: ['tariffs'], queryFn: () => tariffService.listTariffs({ limit: 100 }) });
  const locationsQuery = useQuery({ queryKey: ['locations', 'pricing'], queryFn: () => infrastructureService.listLocations({ limit: 100 }) });
  const chargersQuery = useQuery({ queryKey: ['chargers', 'pricing'], queryFn: () => infrastructureService.listChargers({ limit: 100 }) });
  const evsesQuery = useQuery({ queryKey: ['evses', 'pricing'], queryFn: () => infrastructureService.listEvses({ limit: 100 }) });
  const connectorsQuery = useQuery({ queryKey: ['connectors', 'pricing'], queryFn: () => infrastructureService.listConnectors({ limit: 200 }) });
  const fleetsQuery = useQuery({ queryKey: ['fleets', 'pricing'], queryFn: () => fleetService.listFleets({ limit: 100 }) });
  const assignments: TariffAssignmentItem[] = assignmentsQuery.data || [];
  const tariffs = tariffsQuery.data?.data || [];
  const targets = useMemo(() => ({
    Location: locationsQuery.data?.data || [],
    Charger: chargersQuery.data?.data || [],
    EVSE: evsesQuery.data || [],
    Connector: connectorsQuery.data || [],
    Fleet: fleetsQuery.data?.data || [],
  }), [locationsQuery.data, chargersQuery.data, evsesQuery.data, connectorsQuery.data, fleetsQuery.data]);
  const connectorOptions = connectorsQuery.data || [];
  const selectedConnector = connectorOptions.find((item: any) => item._id === connectorId);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['tariff-assignments'] });
    queryClient.invalidateQueries({ queryKey: ['tariffs', 'overview'] });
  };
  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => editing
      ? pricingService.updateAssignment(editing._id, payload)
      : pricingService.createAssignment(payload),
    onSuccess: () => { refresh(); setOpen(false); setEditing(null); },
  });
  const deleteMutation = useMutation({ mutationFn: pricingService.deleteAssignment, onSuccess: refresh });
  const previewMutation = useMutation({
    mutationFn: () => pricingService.previewAssignment(connectorId),
  });
  const openNew = () => {
    setEditing(null);
    setForm({ ...emptyForm, tariffId: tariffs[0]?._id || '', effectiveFrom: toLocal(new Date().toISOString()) });
    saveMutation.reset();
    setOpen(true);
  };
  const openEdit = (assignment: TariffAssignmentItem) => {
    setEditing(assignment);
    setForm({
      ...emptyForm,
      tariffId: typeof assignment.tariffId === 'string' ? assignment.tariffId : assignment.tariffId._id,
      scopeType: assignment.scopeType,
      targetId: assignment.targetId || '',
      membershipTier: assignment.membershipTier || '',
      priority: String(assignment.priority),
      effectiveFrom: toLocal(assignment.effectiveFrom),
      effectiveTo: toLocal(assignment.effectiveTo),
      status: assignment.status,
    });
    saveMutation.reset();
    setOpen(true);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const dateValue = (value: string) => value ? new Date(value).toISOString() : null;
    const payload = {
      tariffId: form.tariffId,
      scopeType: form.scopeType,
      targetId: ['Organization', 'Membership'].includes(form.scopeType) ? null : form.targetId,
      membershipTier: form.scopeType === 'Membership' ? form.membershipTier : null,
      priority: Number(form.priority),
      effectiveFrom: dateValue(form.effectiveFrom),
      effectiveTo: dateValue(form.effectiveTo),
      status: form.status,
    };
    saveMutation.mutate(editing ? {
      priority: payload.priority,
      effectiveFrom: payload.effectiveFrom,
      effectiveTo: payload.effectiveTo,
      status: payload.status,
    } : payload);
  };

  if (assignmentsQuery.isError) return <ErrorState message={errText(assignmentsQuery.error)} onRetry={() => assignmentsQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Tariff Assignments"
        description="Resolve the effective tariff by connector, EVSE, charger, location, fleet, membership, then organization."
        actions={can('tariffs:manage') && <Button onClick={openNew}><Plus className="h-4 w-4" /> New assignment</Button>}
      />
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Eye className="h-4 w-4 text-teal-600" /> Assignment preview</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-[1fr_auto]">
          <Select label="Select connector" value={connectorId} onChange={(e) => { setConnectorId(e.target.value); previewMutation.reset(); }}>
            <option value="">Choose connector…</option>
            {connectorOptions.map((connector: any) => <option key={connector._id} value={connector._id}>{connector.portId} · {connector.standard}</option>)}
          </Select>
          <div className="flex items-end"><Button variant="outline" disabled={!connectorId || previewMutation.isPending} loading={previewMutation.isPending} onClick={() => previewMutation.mutate()}>Preview effective tariff</Button></div>
          {previewMutation.data && (
            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 text-xs dark:border-teal-900 dark:bg-teal-950/30 md:col-span-2">
              <p className="font-semibold text-teal-800 dark:text-teal-300">{previewMutation.data.tariff.name} · {previewMutation.data.tariff.code}</p>
              <p className="mt-1 text-[var(--text-secondary)]">
                {formatCurrency(0, previewMutation.data.tariff.currency)} configured currency
                {previewMutation.data.assignment ? ` · ${previewMutation.data.assignment.scopeType} assignment · priority ${previewMutation.data.assignment.priority}` : ' · legacy/default tariff fallback'}
              </p>
            </div>
          )}
          {previewMutation.isError && <p role="alert" className="text-sm text-rose-600 md:col-span-2">{errText(previewMutation.error)}</p>}
          {selectedConnector && <p className="text-[11px] text-[var(--text-muted)] md:col-span-2">Previewing {selectedConnector.portId}; selection is resolved by the backend using the current effective date.</p>}
        </CardContent>
      </Card>

      {assignments.length === 0 ? (
        <EmptyState title="No explicit assignments" description="Legacy tariff scopes and the organization default are still used until you create explicit assignments." />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[10px] uppercase text-[var(--text-muted)]">
                <tr>{['Tariff', 'Scope', 'Target', 'Priority', 'Effective', 'Status', ''].map((head) => <th key={head} className="px-4 py-3">{head}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {assignments.map((assignment) => {
                  const tariff = typeof assignment.tariffId === 'string' ? null : assignment.tariffId;
                  const target = assignment.scopeType === 'Membership' ? assignment.membershipTier :
                    assignment.scopeType === 'Organization' ? 'Organization-wide' :
                    (targets[assignment.scopeType as keyof typeof targets] || []).find((item: any) => item._id === assignment.targetId)?.name ||
                    (targets[assignment.scopeType as keyof typeof targets] || []).find((item: any) => item._id === assignment.targetId)?.portId ||
                    '—';
                  return (
                    <tr key={assignment._id}>
                      <td className="px-4 py-3 font-medium">{tariff?.name || 'Tariff'}</td>
                      <td className="px-4 py-3"><span className="inline-flex items-center gap-1"><Link2 className="h-3 w-3" />{assignment.scopeType}</span></td>
                      <td className="px-4 py-3">{target}</td>
                      <td className="px-4 py-3 font-mono">{assignment.priority}</td>
                      <td className="px-4 py-3">{new Date(assignment.effectiveFrom).toLocaleDateString()} – {assignment.effectiveTo ? new Date(assignment.effectiveTo).toLocaleDateString() : 'Open'}</td>
                      <td className="px-4 py-3"><StatusBadge status={assignment.status} /></td>
                      <td className="px-4 py-3 text-right">
                        {can('tariffs:manage') && <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => openEdit(assignment)} aria-label="Edit assignment"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" onClick={() => deleteMutation.mutate(assignment._id)} aria-label="Delete assignment"><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button>
                        </div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
      {(saveMutation.isError || deleteMutation.isError) && <p role="alert" className="text-sm text-rose-600">{errText(saveMutation.error || deleteMutation.error)}</p>}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Tariff Assignment' : 'Create Tariff Assignment'}>
        <form className="space-y-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Tariff plan" required disabled={Boolean(editing)} value={form.tariffId} onChange={(e) => setForm({ ...form, tariffId: e.target.value })}>
              {tariffs.map((tariff: any) => <option key={tariff._id} value={tariff._id}>{tariff.name} · {tariff.status}</option>)}
            </Select>
            <Select label="Assignment scope" required disabled={Boolean(editing)} value={form.scopeType} onChange={(e) => setForm({ ...form, scopeType: e.target.value, targetId: '', membershipTier: '' })}>
              {SCOPES.map((scope) => <option key={scope}>{scope}</option>)}
            </Select>
            {!['Organization', 'Membership'].includes(form.scopeType) && (
              <Select label={`${form.scopeType} target`} required value={form.targetId} onChange={(e) => setForm({ ...form, targetId: e.target.value })}>
                <option value="">Select target…</option>
                {(targets[form.scopeType as keyof typeof targets] || []).map((item: any) => (
                  <option key={item._id} value={item._id}>{item.name || item.portId || item.evseId || item.chargerId || item.code}</option>
                ))}
              </Select>
            )}
            {form.scopeType === 'Membership' && <Input label="Membership tier" required value={form.membershipTier} onChange={(e) => setForm({ ...form, membershipTier: e.target.value })} />}
            <Input label="Priority (higher wins within scope)" type="number" min="0" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
            <Select label="Assignment status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option>Active</option><option>Inactive</option>
            </Select>
            <Input label="Effective from" type="datetime-local" value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            <Input label="Effective to" type="datetime-local" value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
          </div>
          {saveMutation.isError && <p role="alert" className="text-sm text-rose-600">{errText(saveMutation.error)}</p>}
          <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={saveMutation.isPending}>{editing ? 'Save assignment' : 'Create assignment'}</Button></div>
        </form>
      </Modal>
    </div>
  );
}
