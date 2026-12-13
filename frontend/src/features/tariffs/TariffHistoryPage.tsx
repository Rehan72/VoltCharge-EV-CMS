import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { tariffService } from '@/services/apiServices';
import { formatCurrency } from '@/lib/formatters';
import { EmptyState, ErrorState, PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Select } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Primitives';

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

export function TariffHistoryPage() {
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState(params.get('tariffId') || '');
  const tariffsQuery = useQuery({ queryKey: ['tariffs'], queryFn: () => tariffService.listTariffs({ limit: 100 }) });
  const historyQuery = useQuery({
    queryKey: ['tariffs', selectedId, 'history'],
    queryFn: () => tariffService.getHistory(selectedId),
    enabled: Boolean(selectedId),
  });
  const tariffs = tariffsQuery.data?.data || [];
  const versions = historyQuery.data?.data || [];
  if (tariffsQuery.isError) return <ErrorState message={message(tariffsQuery.error)} onRetry={() => tariffsQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Tariff History" description="Review immutable tariff and time-rule versions. Historical charging sessions retain the version captured at session start." />
      <Card>
        <CardContent className="max-w-lg p-4">
          <Select label="Tariff plan" value={selectedId} onChange={(event) => {
            setSelectedId(event.target.value);
            setParams(event.target.value ? { tariffId: event.target.value } : {});
          }}>
            <option value="">Select a tariff plan…</option>
            {tariffs.map((tariff: any) => <option key={tariff._id} value={tariff._id}>{tariff.name} · {tariff.code}</option>)}
          </Select>
        </CardContent>
      </Card>
      {historyQuery.isError && <ErrorState message={message(historyQuery.error)} onRetry={() => historyQuery.refetch()} />}
      {!selectedId ? <EmptyState title="Select a tariff" description="Version changes and effective pricing history will appear here." /> :
        versions.length === 0 ? <EmptyState title="No versions found" description="This tariff has not recorded a version history yet." /> : (
          <div className="space-y-3">
            {versions.map((version: any) => {
              const tariff = version.snapshot?.tariff || version.snapshot;
              const rules = version.snapshot?.rules || [];
              return (
                <Card key={`${version.tariffId}-${version.version}`}>
                  <CardHeader>
                    <div className="flex items-center gap-2"><History className="h-4 w-4 text-teal-600" /><CardTitle>Version {version.version} · {tariff.name}</CardTitle></div>
                    <Badge variant={version.action === 'Activated' ? 'teal' : 'neutral'}>{version.action}</Badge>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <p className="text-[11px] text-[var(--text-muted)]">{new Date(version.changedAt).toLocaleString()} · {version.changedBy?.name || 'System'} · {tariff.status}</p>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <Stat label="Energy" value={`${formatCurrency(tariff.energyPricePerKwh, tariff.currency)}/kWh`} />
                      <Stat label="Time" value={`${formatCurrency(tariff.timePricePerMinute, tariff.currency)}/min`} />
                      <Stat label="Session start" value={formatCurrency(tariff.sessionStartFee, tariff.currency)} />
                      <Stat label="Taxes" value={tariff.taxConfigurationIds?.length ? `${tariff.taxConfigurationIds.length} configurations` : `${tariff.taxRatePercent || 0}% legacy rate`} />
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {rules.length} time-of-use rules captured · effective {new Date(tariff.effectiveFrom).toLocaleString()} – {tariff.effectiveTo ? new Date(tariff.effectiveTo).toLocaleString() : 'open-ended'} · {tariff.timezone || 'UTC'}
                    </p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-[var(--bg-elevated)]/60 p-2.5"><p className="text-[10px] text-[var(--text-muted)]">{label}</p><p className="mt-1 text-xs font-semibold">{value}</p></div>;
}
