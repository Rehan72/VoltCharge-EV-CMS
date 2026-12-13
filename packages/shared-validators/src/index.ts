import { z } from 'zod';

export const loginValidator = z.object({
  email: z.string().email('Valid work email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerValidator = z.object({
  organizationName: z.string().min(2).max(100).optional(),
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  phone: z.string().optional(),
});

export const locationValidator = z.object({
  siteId: z.string().min(2).max(30),
  name: z.string().min(2).max(120),
  country: z.string().min(2),
  state: z.string().min(2),
  city: z.string().min(2),
  postalCode: z.string().min(3),
  address: z.string().min(5),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  contactPerson: z.string().optional(),
  contactPhone: z.string().optional(),
  parkingCapacity: z.number().min(0).optional(),
  amenities: z.array(z.string()).optional(),
  accessType: z.enum(['Public', 'Private', 'Restricted']).optional(),
  status: z.enum(['Active', 'Inactive', 'Maintenance', 'Archived']).optional(),
  gridCapacityKw: z.number().min(0).optional(),
  solarCapacityKw: z.number().min(0).optional(),
});

export const tariffValidator = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(40),
  description: z.string().optional(),
  currency: z.enum(['INR', 'AED', 'SAR', 'USD', 'EUR']).default('INR'),
  scopeType: z.enum(['Organization', 'Location', 'Charger', 'Connector']).default('Organization'),
  locationId: z.string().optional().nullable(),
  chargerId: z.string().optional().nullable(),
  connectorId: z.string().optional().nullable(),
  energyPricePerKwh: z.number().min(0),
  timePricePerMinute: z.number().min(0).default(0),
  sessionStartFee: z.number().min(0).default(0),
  fixedChargingFee: z.number().min(0).default(0),
  parkingFeePerMinute: z.number().min(0).default(0),
  idleFeePerMinute: z.number().min(0).default(0),
  idleGracePeriodMinutes: z.number().min(0).default(15),
  taxRatePercent: z.number().min(0).max(100).default(18),
  serviceChargePercent: z.number().min(0).max(100).default(0),
  fleetDiscountPercent: z.number().min(0).max(100).default(0),
  membershipDiscountPercent: z.number().min(0).max(100).default(0),
  effectiveFrom: z.string().optional(),
  effectiveTo: z.string().optional().nullable(),
  isDefault: z.boolean().optional(),
  status: z.enum(['Active', 'Inactive', 'Scheduled']).optional(),
});
