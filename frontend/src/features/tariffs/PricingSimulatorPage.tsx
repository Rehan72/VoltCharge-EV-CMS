import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Calculator, Zap } from 'lucide-react';
import { pricingService, tariffService, infrastructureService } from '@/services/apiServices';
import { formatCurrency } from '@/lib/formatters';
import { ErrorState, PageHeader } from '@/components/common/CommonBlocks';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import type { CurrencyCode } from '@/types';

const nowLocal = () => {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Request failed';
}

function isCurrencyCode(value: string): value is CurrencyCode {
  return ['INR', 'AED', 'SAR', 'USD', 'EUR'].includes(value);
}

export function PricingSimulatorPage() {
  const [locationId, setLocationId] = useState('');
  const [chargerId, setChargerId] = useState('');
  const [form, setForm] = useState({
    connectorId: '',
    tariffId: '',
    energyConsumedKwh: '25',
    durationMinutes: '35',
    parkingMinutes: '0',
    idleMinutes: '20',
    chargingAt: nowLocal(),
    promotionCodes: '',
  });
  const tariffsQuery = useQuery({ queryKey: ['tariffs'], queryFn: () => tariffService.listTariffs({ status: 'Active', limit: 100 }) });
  const locationsQuery = useQuery({ queryKey: ['locations', 'pricing'], queryFn: () => infrastructureService.listLocations({ limit: 100 }) });
  const chargersQuery = useQuery({ queryKey: ['chargers', 'pricing'], queryFn: () => infrastructureService.listChargers({ limit: 100 }) });
  const connectorsQuery = useQuery({ queryKey: ['connectors', 'pricing'], queryFn: () => infrastructureService.listConnectors({ limit: 200 }) });
  const tariffs = (tariffsQuery.data?.data || []).filter((tariff: any) => ['Active', 'Scheduled'].includes(tariff.status));
  const locations = locationsQuery.data?.data || [];
  const chargers = (chargersQuery.data?.data || []).filter((charger: any) => !locationId || String(charger.locationId?._id || charger.locationId) === locationId);
  const connectors = (connectorsQuery.data || []).filter((connector: any) =>
    (!chargerId || String(connector.chargerId?._id || connector.chargerId) === chargerId) &&
    (!locationId || String(connector.locationId?._id || connector.locationId) === locationId)
  );
  const calculateMutation = useMutation({
    mutationFn: () => pricingService.calculate({
      connectorId: form.connectorId || undefined,
      tariffId: form.tariffId || undefined,
      energyConsumedKwh: Number(form.energyConsumedKwh),
      durationMinutes: Number(form.durationMinutes),
      parkingMinutes: Number(form.parkingMinutes),
      idleMinutes: Number(form.idleMinutes),
      chargingAt: new Date(form.chargingAt).toISOString(),
      promotionCodes: form.promotionCodes.split(',').map((code) => code.trim()).filter(Boolean),
    }),
  });
  const result = calculateMutation.data;
  const breakdown = result?.breakdown;
  const currency: CurrencyCode = breakdown && isCurrencyCode(breakdown.currency) ? breakdown.currency : 'INR';
  if (tariffsQuery.isError) return <ErrorState message={message(tariffsQuery.error)} onRetry={() => tariffsQuery.refetch()} />;
  return (
    <div className="space-y-6">
      <PageHeader title="Pricing Simulator" description="Get a backend-calculated estimate with the effective tariff, time window, promotions, and configured taxes." />
      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader><CardTitle className="flex items-center gap-2"><Calculator className="h-4 w-4 text-teal-600" /> Session inputs</CardTitle></CardHeader>
          <CardContent>
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); calculateMutation.mutate(); }}>
              <p className="text-[11px] text-[var(--text-muted)]">Organization is determined from your authenticated account. Prices are resolved and calculated by the API.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label="Location" value={locationId} onChange={(e) => { setLocationId(e.target.value); setChargerId(''); setForm({ ...form, connectorId: '' }); }}>
                  <option value="">All locations / use tariff only</option>
                  {locations.map((location: any) => <option key={location._id} value={location._id}>{location.name}</option>)}
                </Select>
                <Select label="Charger" value={chargerId} onChange={(e) => { setChargerId(e.target.value); setForm({ ...form, connectorId: '' }); }}>
                  <option value="">Select charger (optional)</option>
                  {chargers.map((charger: any) => <option key={charger._id} value={charger._id}>{charger.name || charger.chargerId} · {charger.chargerType}</option>)}
                </Select>
                <Select label="Connector" value={form.connectorId} onChange={(e) => setForm({ ...form, connectorId: e.target.value })}>
                  <option value="">Select connector (optional if tariff chosen)</option>
                  {connectors.map((connector: any) => <option key={connector._id} value={connector._id}>{connector.portId} · {connector.standard}</option>)}
                </Select>
                <Select label="Tariff override" value={form.tariffId} onChange={(e) => setForm({ ...form, tariffId: e.target.value })}>
                  <option value="">Resolve effective assigned tariff</option>
                  {tariffs.map((tariff: any) => <option key={tariff._id} value={tariff._id}>{tariff.name} · {tariff.code}</option>)}
                </Select>
                <Input label="Energy consumed (kWh)" type="number" min="0" step="0.001" required value={form.energyConsumedKwh} onChange={(e) => setForm({ ...form, energyConsumedKwh: e.target.value })} />
                <Input label="Charging duration (minutes)" type="number" min="0" step="1" required value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: e.target.value })} />
                <Input label="Idle duration (minutes)" type="number" min="0" step="1" value={form.idleMinutes} onChange={(e) => setForm({ ...form, idleMinutes: e.target.value })} />
                <Input label="Parking duration (minutes)" type="number" min="0" step="1" value={form.parkingMinutes} onChange={(e) => setForm({ ...form, parkingMinutes: e.target.value })} />
                <Input label="Charging date and time" type="datetime-local" value={form.chargingAt} onChange={(e) => setForm({ ...form, chargingAt: e.target.value })} />
                <Input label="Promotion codes (comma separated)" value={form.promotionCodes} onChange={(e) => setForm({ ...form, promotionCodes: e.target.value.toUpperCase() })} placeholder="FLEET10" />
              </div>
              {calculateMutation.isError && <p role="alert" className="text-sm text-rose-600">{message(calculateMutation.error)}</p>}
              <Button type="submit" loading={calculateMutation.isPending} disabled={!form.connectorId && !form.tariffId}><Zap className="h-4 w-4" /> Calculate estimate</Button>
            </form>
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Transparent estimate</CardTitle></CardHeader>
          <CardContent>
            {!breakdown ? (
              <div className="rounded-lg border border-dashed border-[var(--border-subtle)] p-8 text-center text-xs text-[var(--text-muted)]">Enter a session profile and calculate to see each fee, discount, tax, and total.</div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg bg-teal-50/70 p-3 dark:bg-teal-950/30">
                  <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">{result.tariff.name} · {result.tariff.code}</p>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">Rate window: {result.snapshot.appliedRuleName} · {result.snapshot.timezone}</p>
                </div>
                <div className="divide-y divide-[var(--border-subtle)] text-xs">
                  <CostLine label="Energy" detail={`${form.energyConsumedKwh} kWh × ${formatCurrency(result.snapshot.energyPricePerKwh, currency)}/kWh`} amount={breakdown.energyCost} currency={currency} />
                  <CostLine label="Charging time" detail={`${form.durationMinutes} min × ${formatCurrency(result.snapshot.timePricePerMinute, currency)}/min`} amount={breakdown.timeCost} currency={currency} />
                  <CostLine label="Session start fee" amount={breakdown.sessionStartFee} currency={currency} />
                  <CostLine label="Fixed session fee" amount={breakdown.fixedChargingFee} currency={currency} />
                  <CostLine label="Parking fee" amount={breakdown.parkingFee} currency={currency} />
                  <CostLine label="Idle fee" detail={`${Math.max(0, Number(form.idleMinutes) - result.snapshot.idleGracePeriodMinutes)} billable min`} amount={breakdown.idleFee} currency={currency} />
                  {breakdown.minimumFeeAdjustment > 0 && <CostLine label="Minimum fee adjustment" amount={breakdown.minimumFeeAdjustment} currency={currency} />}
                  {breakdown.maximumFeeAdjustment < 0 && <CostLine label="Maximum fee adjustment" amount={breakdown.maximumFeeAdjustment} currency={currency} />}
                  <CostLine label="Subtotal" amount={breakdown.subtotal} currency={currency} strong />
                  {breakdown.appliedPromotions?.map((promo: any) => <CostLine key={promo.promotionId} label={`Discount · ${promo.code || promo.name}`} amount={-promo.discountAmount} currency={currency} />)}
                  <CostLine label="Total discounts" amount={-breakdown.discountAmount} currency={currency} />
                  <CostLine label="Service charge" amount={breakdown.serviceCharge} currency={currency} />
                  {breakdown.taxes?.map((tax: any) => (
                    <CostLine key={tax.code} label={`${tax.name} (${tax.ratePercent}%)${tax.taxInclusive ? ' · included' : ''}`} amount={tax.amount} currency={currency} />
                  ))}
                  <CostLine label="Total estimated amount" amount={breakdown.totalAmount} currency={currency} strong total />
                </div>
                <p className="text-[10px] text-[var(--text-muted)]">Estimate only; the charging session stores its own immutable tariff snapshot and final meter readings determine billing.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function CostLine({
  label,
  detail,
  amount,
  currency,
  strong = false,
  total = false,
}: {
  label: string;
  detail?: string;
  amount: number;
  currency: CurrencyCode;
  strong?: boolean;
  total?: boolean;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 py-2 ${total ? 'text-sm text-teal-700 dark:text-teal-300' : ''}`}>
      <div>
        <p className={strong ? 'font-semibold' : 'text-[var(--text-secondary)]'}>{label}</p>
        {detail && <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{detail}</p>}
      </div>
      <span className={`shrink-0 font-mono ${strong ? 'font-semibold' : ''}`}>{formatCurrency(amount, currency)}</span>
    </div>
  );
}
