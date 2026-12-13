import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, Copy, History, Pencil, Play, Plus, Tag, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { tariffService } from '@/services/apiServices';
import { useAuth } from '@/hooks/useAuth';
import { formatCurrency } from '@/lib/formatters';
import { ErrorState, PageHeader, EmptyState } from '@/components/common/CommonBlocks';
import { KpiCard } from '@/components/common/KpiCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Primitives';
import { TariffFormDialog } from './TariffFormDialog';
import type { TariffItem } from '@/types';

function getError(error: unknown) {
  return error instanceof Error ? error.message : undefined;
}

export function TariffsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TariffItem | null>(null);

  const tariffsQuery = useQuery({
    queryKey: ['tariffs'],
    queryFn: () => tariffService.listTariffs({ limit: 100 }),
  });
  const overviewQuery = useQuery({
    queryKey: ['tariffs', 'overview'],
    queryFn: tariffService.getOverview,
  });
  const tariffs: TariffItem[] = tariffsQuery.data?.data || [];
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['tariffs'] });
    queryClient.invalidateQueries({ queryKey: ['tariffs', 'overview'] });
  };

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      editing ? tariffService.updateTariff(editing._id, payload) : tariffService.createTariff(payload),
    onSuccess: () => {
      refresh();
      setDialogOpen(false);
      setEditing(null);
    },
  });
  const activateMutation = useMutation({ mutationFn: tariffService.activateTariff, onSuccess: refresh });
  const archiveMutation = useMutation({ mutationFn: tariffService.deactivateTariff, onSuccess: refresh });
  const duplicateMutation = useMutation({ mutationFn: tariffService.duplicateTariff, onSuccess: refresh });
  const deleteMutation = useMutation({ mutationFn: tariffService.deleteTariff, onSuccess: refresh });

  const openCreate = () => {
    setEditing(null);
    saveMutation.reset();
    setDialogOpen(true);
  };
  const openEdit = (tariff: TariffItem) => {
    setEditing(tariff);
    saveMutation.reset();
    setDialogOpen(true);
  };

  if (tariffsQuery.isError) {
    return <ErrorState message={getError(tariffsQuery.error)} onRetry={() => tariffsQuery.refetch()} />;
  }
  const overview = overviewQuery.data || {};
  const isMutating =
    saveMutation.isPending || activateMutation.isPending || archiveMutation.isPending ||
    duplicateMutation.isPending || deleteMutation.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tariff Plans"
        description="Versioned, effective-dated pricing plans for every charging session."
        actions={can('tariffs:manage') && (
          <Button onClick={openCreate}><Plus className="h-4 w-4" /> Create tariff</Button>
        )}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <KpiCard title="Total tariff plans" value={overview.total ?? tariffs.length} icon={<Tag className="h-4 w-4" />} compact loading={overviewQuery.isLoading} />
        <KpiCard title="Active tariffs" value={overview.active ?? 0} icon={<Play className="h-4 w-4" />} accent="emerald" compact loading={overviewQuery.isLoading} />
        <KpiCard title="Draft tariffs" value={overview.draft ?? 0} icon={<Pencil className="h-4 w-4" />} accent="sky" compact loading={overviewQuery.isLoading} />
        <KpiCard title="Expired tariffs" value={overview.expired ?? 0} icon={<Archive className="h-4 w-4" />} accent="amber" compact loading={overviewQuery.isLoading} />
        <KpiCard title="Locations assigned" value={overview.locationsAssigned ?? 0} icon={<Tag className="h-4 w-4" />} accent="teal" compact loading={overviewQuery.isLoading} />
        <KpiCard title="Chargers assigned" value={overview.chargersAssigned ?? 0} icon={<Tag className="h-4 w-4" />} accent="teal" compact loading={overviewQuery.isLoading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-1">
          <CardHeader><CardTitle>Pricing analytics</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg bg-[var(--bg-elevated)]/60 p-4">
              <p className="text-xs text-[var(--text-muted)]">Average active energy price</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
                {formatCurrency(overview.averagePricePerKwh || 0, 'INR')} <span className="text-sm font-normal">/ kWh</span>
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">Across active plans; each tariff retains its configured currency.</p>
            </div>
            <div className="space-y-2">
              {tariffs.filter((tariff) => tariff.status === 'Active').slice(0, 4).map((tariff) => {
                const max = Math.max(1, ...tariffs.map((item) => item.energyPricePerKwh));
                return (
                  <div key={tariff._id}>
                    <div className="mb-1 flex justify-between gap-2 text-[11px]">
                      <span className="truncate text-[var(--text-secondary)]">{tariff.name}</span>
                      <span className="shrink-0 font-mono">{formatCurrency(tariff.energyPricePerKwh, tariff.currency)}/kWh</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-elevated)]">
                      <div className="h-1.5 rounded-full bg-teal-500" style={{ width: `${Math.min(100, (tariff.energyPricePerKwh / max) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
              {tariffs.filter((tariff) => tariff.status === 'Active').length === 0 && (
                <p className="text-xs text-[var(--text-muted)]">Activate a tariff to see pricing comparisons.</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Recent tariff changes</CardTitle></CardHeader>
          <CardContent>
            {(overview.recentChanges || []).length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Changes to tariff plans will appear here.</p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {overview.recentChanges.map((change: any) => (
                  <div key={`${change.tariffId}-${change.version}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--text-primary)]">{change.snapshot?.tariff?.name || 'Tariff update'}</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Version {change.version} · {change.changedBy?.name || 'System'} · {new Date(change.changedAt).toLocaleString()}</p>
                    </div>
                    <Badge variant="neutral">{change.action}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {tariffs.length === 0 ? (
        <EmptyState title="No tariff plans yet" description="Create a draft plan, configure its pricing, then activate it." action={can('tariffs:manage') ? <Button onClick={openCreate}><Plus className="h-4 w-4" /> Create tariff</Button> : undefined} />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {tariffs.map((tariff) => (
            <Card key={tariff._id}>
              <CardHeader>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{tariff.name}</CardTitle>
                    {tariff.isDefault && <Badge variant="teal">Organization default</Badge>}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{tariff.code} · {tariff.currency} · v{tariff.version || 1}</p>
                </div>
                <StatusBadge status={tariff.status} />
              </CardHeader>
              <CardContent className="space-y-4">
                {tariff.description && <p className="text-xs text-[var(--text-secondary)]">{tariff.description}</p>}
                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  {[
                    ['Energy', `${formatCurrency(tariff.energyPricePerKwh, tariff.currency)}/kWh`],
                    ['Time', `${formatCurrency(tariff.timePricePerMinute, tariff.currency)}/min`],
                    ['Start fee', formatCurrency(tariff.sessionStartFee, tariff.currency)],
                    ['Idle', `${formatCurrency(tariff.idleFeePerMinute, tariff.currency)}/min after ${tariff.idleGracePeriodMinutes}m`],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-[var(--bg-elevated)]/60 p-2.5">
                      <p className="text-[10px] text-[var(--text-muted)]">{label}</p>
                      <p className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)]">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {new Date(tariff.effectiveFrom).toLocaleDateString()} – {tariff.effectiveTo ? new Date(tariff.effectiveTo).toLocaleDateString() : 'No end date'}
                    {' · '}{tariff.rules?.length || 0} time rules
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {can('tariffs:manage') && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(tariff)} aria-label={`Edit ${tariff.name}`}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" disabled={isMutating} onClick={() => duplicateMutation.mutate(tariff._id)} aria-label={`Duplicate ${tariff.name}`}><Copy className="h-3.5 w-3.5" /></Button>
                        {tariff.status === 'Draft' || tariff.status === 'Inactive' ? (
                          <Button size="sm" variant="outline" disabled={isMutating} onClick={() => activateMutation.mutate(tariff._id)}><Play className="h-3.5 w-3.5" /> Activate</Button>
                        ) : tariff.status !== 'Archived' && (
                          <Button size="sm" variant="outline" disabled={isMutating} onClick={() => archiveMutation.mutate(tariff._id)}><Archive className="h-3.5 w-3.5" /> Archive</Button>
                        )}
                        {tariff.status === 'Draft' && (
                          <Button size="sm" variant="ghost" disabled={isMutating} onClick={() => deleteMutation.mutate(tariff._id)} aria-label={`Delete ${tariff.name}`}><Trash2 className="h-3.5 w-3.5 text-rose-600" /></Button>
                        )}
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => navigate(`/tariff-history?tariffId=${tariff._id}`)} aria-label={`View ${tariff.name} history`}><History className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {(saveMutation.isError || activateMutation.isError || archiveMutation.isError || duplicateMutation.isError || deleteMutation.isError) && (
        <p role="alert" className="text-sm text-rose-600">
          {getError(saveMutation.error || activateMutation.error || archiveMutation.error || duplicateMutation.error || deleteMutation.error)}
        </p>
      )}
      <TariffFormDialog
        open={dialogOpen}
        tariff={editing}
        loading={saveMutation.isPending}
        error={getError(saveMutation.error)}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
        }}
        onSubmit={(payload) => saveMutation.mutate(payload)}
      />
    </div>
  );
}
