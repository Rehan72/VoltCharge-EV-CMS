import { describe, expect, it } from 'vitest';
import { calculateSessionCost } from '../src/services/tariff-calculation.service.js';
import { resolveTimeOfUseRule } from '../src/services/tariff.service.js';

describe('pricing calculations', () => {
  it('calculates energy, time, and fixed session fees with decimal-safe rounding', () => {
    const result = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 15.75,
      timePricePerMinute: 0.5,
      sessionStartFee: 2,
      fixedChargingFee: 1,
      idleGracePeriodMinutes: 0,
    }, {
      energyConsumedKwh: 1.2,
      durationMinutes: 10,
    });

    expect(result.energyCost).toBe(18.9);
    expect(result.timeCost).toBe(5);
    expect(result.subtotal).toBe(26.9);
    expect(result.totalAmount).toBe(26.9);
  });

  it('applies idle grace, minimum and maximum session fees', () => {
    const idle = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 0,
      idleFeePerMinute: 2,
      idleGracePeriodMinutes: 10,
    }, { idleMinutes: 15 });
    expect(idle.idleFee).toBe(10);

    const minimum = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 1,
      minimumChargingFee: 5,
    }, { energyConsumedKwh: 1 });
    expect(minimum.subtotal).toBe(5);
    expect(minimum.minimumFeeAdjustment).toBe(4);

    const maximum = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 10,
      maximumSessionFee: 20,
    }, { energyConsumedKwh: 3 });
    expect(maximum.subtotal).toBe(20);
    expect(maximum.maximumFeeAdjustment).toBe(-10);
  });

  it('applies percentage promotions and configured exclusive taxes', () => {
    const result = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 10,
      serviceChargePercent: 5,
      promotions: [{
        promotionId: 'promotion-1',
        name: 'Ten percent',
        code: 'SAVE10',
        discountType: 'Percentage',
        value: 10,
        minimumTransactionAmount: 0,
      }],
      taxes: [{
        name: 'GST',
        code: 'GST',
        ratePercent: 18,
        taxInclusive: false,
        appliesTo: [],
      }],
    }, { energyConsumedKwh: 10 });

    expect(result.subtotal).toBe(100);
    expect(result.discountAmount).toBe(10);
    expect(result.serviceCharge).toBe(4.5);
    expect(result.taxAmount).toBeCloseTo(17.01, 2);
    expect(result.totalAmount).toBeCloseTo(111.51, 2);
  });

  it('extracts tax from inclusive prices without adding it twice', () => {
    const result = calculateSessionCost({
      currency: 'INR',
      energyPricePerKwh: 100,
      taxes: [{
        name: 'VAT',
        code: 'VAT',
        ratePercent: 18,
        taxInclusive: true,
        appliesTo: [],
      }],
    }, { energyConsumedKwh: 1 });

    expect(result.taxAmount).toBe(15.25);
    expect(result.totalAmount).toBe(100);
  });

  it('selects time-of-use rules by local timezone, date, and explicit priority', () => {
    const rules = [
      {
        _id: 'lower-priority',
        name: 'Evening peak',
        dayType: 'Weekday',
        startTime: '18:00',
        endTime: '22:00',
        timezone: 'Asia/Kolkata',
        priority: 10,
      },
      {
        _id: 'higher-priority',
        name: 'Special peak',
        dayType: 'All',
        startTime: '18:00',
        endTime: '20:00',
        timezone: 'Asia/Kolkata',
        priority: 20,
      },
    ];

    expect(resolveTimeOfUseRule(rules, new Date('2026-12-14T13:00:00.000Z'), 'UTC')?.name).toBe('Special peak');
    expect(resolveTimeOfUseRule(rules, new Date('2026-12-14T12:00:00.000Z'), 'UTC')).toBeNull();
  });

  it('attributes overnight windows to the local day on which they start', () => {
    const weekdayNight = {
      name: 'Weekday night',
      dayType: 'Weekday',
      startTime: '23:00',
      endTime: '06:00',
      timezone: 'Asia/Kolkata',
      priority: 10,
    };

    expect(resolveTimeOfUseRule(
      [weekdayNight],
      new Date('2026-12-14T19:30:00.000Z'),
      'UTC'
    )?.name).toBe('Weekday night');
    expect(resolveTimeOfUseRule(
      [weekdayNight],
      new Date('2026-12-20T19:30:00.000Z'),
      'UTC'
    )).toBeNull();
  });
});
