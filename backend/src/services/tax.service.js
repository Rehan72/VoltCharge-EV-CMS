import { TaxConfiguration } from '../models/index.js';
import { toMoneyNumber, toScaled, multiplyScaled, divideScaled, percentOf, toMinorUnits } from './money.js';

export async function resolveTaxesForTariff(tariff, atDate = new Date()) {
  if (tariff.taxConfigurationIds?.length) {
    const taxes = await TaxConfiguration.find({
      _id: { $in: tariff.taxConfigurationIds },
      organizationId: tariff.organizationId,
      status: { $in: ['Active', 'Scheduled'] },
      effectiveFrom: { $lte: atDate },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: atDate } }],
    })
      .sort({ priority: 1, _id: 1 })
      .lean();

    return taxes.map((tax) => ({
      taxConfigurationId: tax._id,
      name: tax.name,
      code: tax.code,
      taxType: tax.taxType,
      ratePercent: tax.ratePercent,
      taxInclusive: tax.taxInclusive,
      appliesTo: tax.appliesTo || [],
    }));
  }

  if ((tariff.taxRatePercent || 0) <= 0) return [];
  return [
    {
      name: 'Configured tax',
      code: 'TARIFF-TAX',
      taxType: 'Custom',
      ratePercent: tariff.taxRatePercent,
      taxInclusive: Boolean(tariff.taxInclusive),
      appliesTo: [],
    },
  ];
}

export function calculateTaxes(taxableComponents, taxes) {
  const components = Object.entries(taxableComponents)
    .reduce((result, [name, amount]) => ({ ...result, [name]: toScaled(amount) }), {});
  const taxableTotal = Object.values(components).reduce((sum, amount) => sum + amount, 0n);
  let inclusiveBase = taxableTotal;
  let exclusiveTotal = 0n;

  const breakdown = taxes.map((tax) => {
    const rate = toScaled(tax.ratePercent);
    const selectedComponents = tax.appliesTo?.length
      ? tax.appliesTo.reduce((sum, key) => sum + (components[key] || 0n), 0n)
      : (components.Subtotal ?? taxableTotal);
    const amount = tax.taxInclusive
      ? multiplyScaled(
          selectedComponents,
          divideScaled(rate, toScaled(100) + rate)
        )
      : percentOf(selectedComponents, rate);

    if (tax.taxInclusive) inclusiveBase -= amount;
    else exclusiveTotal += amount;

    return {
      taxConfigurationId: tax.taxConfigurationId || null,
      name: tax.name,
      code: tax.code,
      taxType: tax.taxType,
      ratePercent: tax.ratePercent,
      taxInclusive: Boolean(tax.taxInclusive),
      amount: toMoneyNumber(toMinorUnits(amount)),
    };
  });

  const inclusiveTotal = taxableTotal - inclusiveBase;
  const totalTax = toMinorUnits(inclusiveTotal + exclusiveTotal);
  return {
    taxes: breakdown,
    taxAmount: toMoneyNumber(totalTax),
    netTaxableAmount: toMoneyNumber(toMinorUnits(inclusiveBase)),
    exclusiveTaxAmount: toMoneyNumber(toMinorUnits(exclusiveTotal)),
  };
}
