import { z } from 'zod';
import { CURRENCIES, PAYMENT_METHODS } from '../constants/statuses.js';

const effectiveDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid date');
const mongoId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const timezoneName = z.string().trim().min(1).max(100).refine((value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Invalid timezone');

export const tariffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40),
  description: z.string().optional(),
  currency: z.enum(CURRENCIES).default('INR'),
  billingMethod: z.enum(['Energy', 'Time', 'EnergyAndTime', 'Flat']).default('EnergyAndTime'),
  timezone: timezoneName.default('UTC'),
  applicableChargerTypes: z.array(z.enum(['AC', 'DC'])).default([]),
  applicableConnectors: z.array(z.string().trim().min(1).max(40)).default([]),
  scopeType: z.enum(['Organization', 'Location', 'Charger', 'EVSE', 'Connector']).default('Organization'),
  locationId: mongoId.optional().nullable(),
  chargerId: mongoId.optional().nullable(),
  evseId: mongoId.optional().nullable(),
  connectorId: mongoId.optional().nullable(),
  energyPricePerKwh: z.number().min(0),
  timePricePerMinute: z.number().min(0).default(0),
  sessionStartFee: z.number().min(0).default(0),
  fixedChargingFee: z.number().min(0).default(0),
  parkingFeePerMinute: z.number().min(0).default(0),
  idleFeePerMinute: z.number().min(0).default(0),
  idleGracePeriodMinutes: z.number().min(0).default(15),
  minimumChargingFee: z.number().min(0).default(0),
  maximumSessionFee: z.number().min(0).nullable().default(null),
  pricingComponents: z.object({
    energy: z.boolean().optional(),
    time: z.boolean().optional(),
    sessionStart: z.boolean().optional(),
    fixedSession: z.boolean().optional(),
    parking: z.boolean().optional(),
    idle: z.boolean().optional(),
    minimum: z.boolean().optional(),
    maximum: z.boolean().optional(),
  }).optional(),
  taxInclusive: z.boolean().default(false),
  taxConfigurationIds: z.array(mongoId).default([]),
  taxRatePercent: z.number().min(0).max(100).default(0),
  serviceChargePercent: z.number().min(0).max(100).default(0),
  fleetDiscountPercent: z.number().min(0).max(100).default(0),
  membershipDiscountPercent: z.number().min(0).max(100).default(0),
  effectiveFrom: effectiveDate.optional(),
  effectiveTo: effectiveDate.optional().nullable(),
  isDefault: z.boolean().optional(),
  status: z.enum(['Draft', 'Active', 'Scheduled', 'Expired', 'Archived', 'Inactive']).optional(),
}).strict();

export const tariffUpdateSchema = tariffSchema.partial().strict();

const tariffRuleFields = z.object({
  tariffId: mongoId,
  name: z.string().trim().min(2).max(120),
  dayType: z.enum(['All', 'Weekday', 'Weekend', 'Holiday']).default('All'),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).default([]),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timezone: timezoneName.default('UTC'),
  effectiveFrom: effectiveDate.optional().nullable(),
  effectiveTo: effectiveDate.optional().nullable(),
  holidayDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
  rateType: z.enum(['Peak', 'OffPeak', 'Standard']).default('Standard'),
  energyPricePerKwh: z.number().min(0).optional(),
  timePricePerMinute: z.number().min(0).optional(),
  multiplier: z.number().min(0.1).max(10).default(1),
  priority: z.number().int().min(0).max(100000).default(100),
  isActive: z.boolean().default(true),
}).strict();

export const tariffRuleSchema = tariffRuleFields.refine((value) => value.startTime !== value.endTime, {
  message: 'A time window must have a non-zero duration',
  path: ['endTime'],
});
export const tariffRuleUpdateSchema = tariffRuleFields.omit({ tariffId: true }).partial().strict().refine(
  (value) => !value.startTime || !value.endTime || value.startTime !== value.endTime,
  { message: 'A time window must have a non-zero duration', path: ['endTime'] }
);

export const tariffAssignmentSchema = z.object({
  tariffId: mongoId,
  scopeType: z.enum(['Organization', 'Location', 'Charger', 'EVSE', 'Connector', 'Fleet', 'Membership']),
  targetId: mongoId.optional().nullable(),
  membershipTier: z.string().trim().min(1).max(80).optional().nullable(),
  priority: z.number().int().min(0).max(100000).default(100),
  effectiveFrom: effectiveDate.optional(),
  effectiveTo: effectiveDate.optional().nullable(),
  status: z.enum(['Active', 'Inactive']).default('Active'),
}).strict().superRefine((value, ctx) => {
  const needsTarget = !['Organization', 'Membership'].includes(value.scopeType);
  if (needsTarget && !value.targetId) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetId'], message: 'A target is required for this assignment scope' });
  }
  if (value.scopeType === 'Membership' && !value.membershipTier) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['membershipTier'], message: 'Membership tier is required' });
  }
  if (value.effectiveFrom && value.effectiveTo && Date.parse(value.effectiveFrom) > Date.parse(value.effectiveTo)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['effectiveTo'], message: 'End date must be on or after start date' });
  }
});

export const tariffAssignmentUpdateSchema = z.object({
  priority: z.number().int().min(0).max(100000).optional(),
  effectiveFrom: effectiveDate.optional(),
  effectiveTo: effectiveDate.optional().nullable(),
  status: z.enum(['Active', 'Inactive']).optional(),
}).strict();

export const assignmentPreviewSchema = z.object({
  connectorId: mongoId,
  atDate: effectiveDate.optional(),
}).strict();

export const pricingCalculateSchema = z.object({
  tariffId: mongoId.optional().nullable(),
  connectorId: mongoId.optional().nullable(),
  locationId: mongoId.optional().nullable(),
  chargerId: mongoId.optional().nullable(),
  evseId: mongoId.optional().nullable(),
  fleetId: mongoId.optional().nullable(),
  membershipTier: z.string().optional().nullable(),
  energyConsumedKwh: z.number().min(0).max(100000).default(0),
  durationMinutes: z.number().min(0).max(1000000).default(0),
  parkingMinutes: z.number().min(0).max(1000000).default(0),
  idleMinutes: z.number().min(0).max(1000000).default(0),
  chargingAt: effectiveDate.optional(),
  promotionCodes: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
}).strict().refine((value) => value.connectorId || value.tariffId, {
  message: 'Select a connector or tariff to calculate pricing',
  path: ['connectorId'],
});

const promotionFields = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(80).optional().nullable(),
  discountType: z.enum(['Percentage', 'FixedAmount']),
  value: z.number().min(0),
  currency: z.enum(CURRENCIES).default('INR'),
  maxDiscountAmount: z.number().min(0).optional().nullable(),
  minimumTransactionAmount: z.number().min(0).default(0),
  usageLimit: z.number().int().min(1).optional().nullable(),
  startsAt: effectiveDate,
  expiresAt: effectiveDate.optional().nullable(),
  organizationIds: z.array(mongoId).default([]),
  locationIds: z.array(mongoId).default([]),
  tariffIds: z.array(mongoId).default([]),
  fleetIds: z.array(mongoId).default([]),
  membershipTiers: z.array(z.string().trim().min(1)).default([]),
  status: z.enum(['Draft', 'Active', 'Inactive']).default('Draft'),
}).strict();

export const promotionSchema = promotionFields.superRefine((value, ctx) => {
  if (value.discountType === 'Percentage' && value.value > 100) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['value'], message: 'Percentage discount cannot exceed 100' });
  }
  if (value.expiresAt && Date.parse(value.startsAt) > Date.parse(value.expiresAt)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['expiresAt'], message: 'Expiry must be on or after start date' });
  }
  if (!value.code && !value.fleetIds.length && !value.membershipTiers.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['code'], message: 'A promotion needs a code or eligible fleet/membership tiers' });
  }
});

export const promotionUpdateSchema = promotionFields.partial().strict();

const taxConfigurationFields = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(40),
  taxType: z.enum(['GST', 'VAT', 'ServiceTax', 'Custom']).default('Custom'),
  ratePercent: z.number().min(0).max(100),
  taxInclusive: z.boolean().default(false),
  appliesTo: z.array(z.enum(['Energy', 'Time', 'SessionFee', 'Parking', 'Idle', 'ServiceCharge', 'Subtotal'])).default([]),
  priority: z.number().int().min(0).max(100000).default(100),
  effectiveFrom: effectiveDate,
  effectiveTo: effectiveDate.optional().nullable(),
  status: z.enum(['Active', 'Inactive', 'Scheduled', 'Expired']).default('Active'),
}).strict();

export const taxConfigurationSchema = taxConfigurationFields.refine((value) => !value.effectiveTo || Date.parse(value.effectiveFrom) <= Date.parse(value.effectiveTo), {
  message: 'End date must be on or after start date',
  path: ['effectiveTo'],
});

export const taxConfigurationUpdateSchema = taxConfigurationFields.partial().strict();

export const startSessionSchema = z.object({
  connectorId: mongoId,
  driverId: mongoId,
  vehicleId: mongoId.optional().nullable(),
  rfidCardId: mongoId.optional().nullable(),
  meterStartKwh: z.number().min(0).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  authMethod: z.enum(['App', 'RFID', 'Remote', 'PlugAndCharge']).optional(),
  promotionCodes: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
}).strict();

export const stopSessionSchema = z.object({
  energyConsumedKwh: z.number().min(0).optional(),
  idleMinutes: z.number().min(0).optional(),
  parkingMinutes: z.number().min(0).optional(),
  stopReason: z.string().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
});

export const reservationSchema = z.object({
  connectorId: mongoId,
  driverId: mongoId,
  vehicleId: mongoId.optional().nullable(),
  startTime: z.string().min(8),
  endTime: z.string().min(8),
  reservationFee: z.number().min(0).optional(),
  currency: z.enum(CURRENCIES).optional(),
});
