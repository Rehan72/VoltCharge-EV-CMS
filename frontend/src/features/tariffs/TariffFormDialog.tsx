import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pricingService } from '@/services/apiServices';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import type { TariffItem } from '@/types';

const COMPONENTS = [
  ['energy', 'Energy fee'],
  ['time', 'Time fee'],
  ['sessionStart', 'Session start fee'],
  ['fixedSession', 'Fixed session fee'],
  ['parking', 'Parking fee'],
  ['idle', 'Idle fee'],
  ['minimum', 'Minimum charging fee'],
  ['maximum', 'Maximum session fee'],
] as const;

const defaults = {
  name: '',
  code: '',
  description: '',
  currency: 'INR',
  billingMethod: 'EnergyAndTime',
  timezone: 'Asia/Kolkata',
  energyPricePerKwh: '15',
  timePricePerMinute: '0',
  sessionStartFee: '0',
  fixedChargingFee: '0',
  parkingFeePerMinute: '0',
  idleFeePerMinute: '0',
  idleGracePeriodMinutes: '15',
  minimumChargingFee: '0',
  maximumSessionFee: '',
  taxRatePercent: '0',
  serviceChargePercent: '0',
  effectiveFrom: '',
  effectiveTo: '',
  taxInclusive: false,
  isDefault: false,
  applicableChargerTypes: [] as string[],
  applicableConnectors: [] as string[],
  taxConfigurationIds: [] as string[],
  pricingComponents: {
    energy: true,
    time: true,
    sessionStart: true,
    fixedSession: true,
    parking: true,
    idle: true,
    minimum: false,
    maximum: false,
  },
};

function localDateTime(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function TariffFormDialog({
  open,
  tariff,
  loading = false,
  error,
  onClose,
  onSubmit,
}: {
  open: boolean;
  tariff?: TariffItem | null;
  loading?: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const [form, setForm] = useState(defaults);
  const [connectorType, setConnectorType] = useState('');
  const taxQuery = useQueryTaxConfigs(open);

  useEffect(() => {
    if (!open) return;
    if (!tariff) {
      setForm({ ...defaults, effectiveFrom: localDateTime(new Date().toISOString()) });
      setConnectorType('');
      return;
    }
    setForm({
      ...defaults,
      name: tariff.name,
      code: tariff.code,
      description: tariff.description || '',
      currency: tariff.currency,
      billingMethod: tariff.billingMethod || 'EnergyAndTime',
      timezone: tariff.timezone || 'UTC',
      energyPricePerKwh: String(tariff.energyPricePerKwh),
      timePricePerMinute: String(tariff.timePricePerMinute),
      sessionStartFee: String(tariff.sessionStartFee),
      fixedChargingFee: String(tariff.fixedChargingFee),
      parkingFeePerMinute: String(tariff.parkingFeePerMinute),
      idleFeePerMinute: String(tariff.idleFeePerMinute),
      idleGracePeriodMinutes: String(tariff.idleGracePeriodMinutes),
      minimumChargingFee: String(tariff.minimumChargingFee || 0),
      maximumSessionFee: tariff.maximumSessionFee == null ? '' : String(tariff.maximumSessionFee),
      taxRatePercent: String(tariff.taxRatePercent || 0),
      serviceChargePercent: String(tariff.serviceChargePercent || 0),
      effectiveFrom: localDateTime(tariff.effectiveFrom),
      effectiveTo: localDateTime(tariff.effectiveTo),
      taxInclusive: Boolean(tariff.taxInclusive),
      isDefault: Boolean(tariff.isDefault),
      applicableChargerTypes: tariff.applicableChargerTypes || [],
      applicableConnectors: tariff.applicableConnectors || [],
      taxConfigurationIds: tariff.taxConfigurationIds || [],
      pricingComponents: { ...defaults.pricingComponents, ...tariff.pricingComponents },
    });
  }, [open, tariff]);

  const setField = (field: string, value: unknown) =>
    setForm((current) => ({ ...current, [field]: value }));

  const toggleArray = (field: 'applicableChargerTypes' | 'applicableConnectors', value: string) => {
    const values = form[field];
    setField(field, values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const dateValue = (value: string) => value ? new Date(value).toISOString() : null;
    onSubmit({
      name: form.name,
      code: form.code,
      description: form.description,
      currency: form.currency,
      billingMethod: form.billingMethod,
      timezone: form.timezone,
      scopeType: 'Organization',
      energyPricePerKwh: Number(form.energyPricePerKwh),
      timePricePerMinute: Number(form.timePricePerMinute),
      sessionStartFee: Number(form.sessionStartFee),
      fixedChargingFee: Number(form.fixedChargingFee),
      parkingFeePerMinute: Number(form.parkingFeePerMinute),
      idleFeePerMinute: Number(form.idleFeePerMinute),
      idleGracePeriodMinutes: Number(form.idleGracePeriodMinutes),
      minimumChargingFee: Number(form.minimumChargingFee),
      maximumSessionFee: form.maximumSessionFee === '' ? null : Number(form.maximumSessionFee),
      taxRatePercent: Number(form.taxRatePercent),
      serviceChargePercent: Number(form.serviceChargePercent),
      effectiveFrom: dateValue(form.effectiveFrom),
      effectiveTo: dateValue(form.effectiveTo),
      taxInclusive: form.taxInclusive,
      isDefault: form.isDefault,
      applicableChargerTypes: form.applicableChargerTypes,
      applicableConnectors: form.applicableConnectors,
      taxConfigurationIds: form.taxConfigurationIds,
      pricingComponents: form.pricingComponents,
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={tariff ? 'Edit Tariff Plan' : 'Create Tariff Plan'}>
      <form onSubmit={submit} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Tariff name" required maxLength={120} value={form.name} onChange={(e) => setField('name', e.target.value)} />
          <Input label="Tariff ID" required maxLength={40} value={form.code} onChange={(e) => setField('code', e.target.value.toUpperCase())} />
          <Input label="Description" value={form.description} onChange={(e) => setField('description', e.target.value)} />
          <Select label="Currency" value={form.currency} onChange={(e) => setField('currency', e.target.value)}>
            {['INR', 'AED', 'SAR', 'USD', 'EUR'].map((currency) => <option key={currency}>{currency}</option>)}
          </Select>
          <Select label="Billing method" value={form.billingMethod} onChange={(e) => setField('billingMethod', e.target.value)}>
            <option value="EnergyAndTime">Energy + time</option>
            <option value="Energy">Energy only</option>
            <option value="Time">Time only</option>
            <option value="Flat">Flat session fees</option>
          </Select>
          <Input label="Timezone" value={form.timezone} onChange={(e) => setField('timezone', e.target.value)} placeholder="Asia/Kolkata" />
          <Input label="Effective from" type="datetime-local" value={form.effectiveFrom} onChange={(e) => setField('effectiveFrom', e.target.value)} />
          <Input label="Effective to" type="datetime-local" value={form.effectiveTo} onChange={(e) => setField('effectiveTo', e.target.value)} />
        </div>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Pricing components</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ['energyPricePerKwh', 'Energy per kWh'],
              ['timePricePerMinute', 'Time per minute'],
              ['sessionStartFee', 'Session start fee'],
              ['fixedChargingFee', 'Fixed session fee'],
              ['parkingFeePerMinute', 'Parking per minute'],
              ['idleFeePerMinute', 'Idle per minute'],
              ['idleGracePeriodMinutes', 'Idle grace (minutes)'],
              ['minimumChargingFee', 'Minimum session fee'],
              ['maximumSessionFee', 'Maximum session fee'],
            ].map(([field, label]) => (
              <Input
                key={field}
                label={label}
                type="number"
                min="0"
                step="0.01"
                value={form[field as keyof typeof form] as string}
                onChange={(e) => setField(field, e.target.value)}
              />
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-4">
            {COMPONENTS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={form.pricingComponents[key]}
                  onChange={(e) => setForm((current) => ({
                    ...current,
                    pricingComponents: { ...current.pricingComponents, [key]: e.target.checked },
                  }))}
                />
                {label} enabled
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Legacy tax rate (%)" type="number" min="0" max="100" step="0.01" value={form.taxRatePercent} onChange={(e) => setField('taxRatePercent', e.target.value)} />
          <Input label="Service charge (%)" type="number" min="0" max="100" step="0.01" value={form.serviceChargePercent} onChange={(e) => setField('serviceChargePercent', e.target.value)} />
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input type="checkbox" checked={form.taxInclusive} onChange={(e) => setField('taxInclusive', e.target.checked)} />
            Tax is included in listed prices
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setField('isDefault', e.target.checked)} />
            Set as organization default tariff
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Applicable charger types</p>
            {['AC', 'DC'].map((item) => (
              <label key={item} className="mr-4 inline-flex items-center gap-2 text-xs">
                <input type="checkbox" checked={form.applicableChargerTypes.includes(item)} onChange={() => toggleArray('applicableChargerTypes', item)} />
                {item}
              </label>
            ))}
          </div>
          <Select label="Add applicable connector" value={connectorType} onChange={(e) => {
            const value = e.target.value;
            setConnectorType(value);
            if (value && !form.applicableConnectors.includes(value)) toggleArray('applicableConnectors', value);
          }}>
            <option value="">All connector types</option>
            {['Type 2', 'CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'].map((item) => <option key={item}>{item}</option>)}
          </Select>
        </div>
        {form.applicableConnectors.length > 0 && (
          <p className="text-xs text-[var(--text-muted)]">Connector types: {form.applicableConnectors.join(', ')}</p>
        )}
        {taxQuery.data?.length > 0 && (
          <div className="rounded-lg border border-[var(--border-subtle)] p-3">
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Tax configurations</p>
            <div className="flex flex-wrap gap-3">
              {taxQuery.data.map((tax: any) => (
                <label key={tax._id} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.taxConfigurationIds.includes(tax._id)}
                    onChange={(e) => setForm((current) => ({
                      ...current,
                      taxConfigurationIds: e.target.checked
                        ? [...current.taxConfigurationIds, tax._id]
                        : current.taxConfigurationIds.filter((id) => id !== tax._id),
                    }))}
                  />
                  {tax.name} ({tax.ratePercent}%)
                </label>
              ))}
            </div>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={loading}>{tariff ? 'Save changes' : 'Create draft'}</Button>
        </div>
      </form>
    </Modal>
  );
}

function useQueryTaxConfigs(enabled: boolean) {
  return useQuery({
    queryKey: ['tax-configurations'],
    queryFn: pricingService.listTaxConfigurations,
    enabled,
  });
}
