import { z } from 'zod';
import { CURRENCIES } from '../constants/statuses.js';
import { ROLE_LIST, ROLES } from '../constants/roles.js';

const organizationRoleList = ROLE_LIST.filter((role) => role !== ROLES.SUPER_ADMIN);

export const organizationUpdateSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    contactEmail: z.string().email().optional(),
    contactPhone: z.string().max(40).optional(),
    address: z.string().max(500).optional(),
    taxId: z.string().max(80).optional(),
    defaultCurrency: z.enum(CURRENCIES).optional(),
    defaultTimezone: z.string().min(2).max(60).optional(),
    billingConfig: z
      .object({
        gstRatePercent: z.number().min(0).max(100).optional(),
        serviceChargePercent: z.number().min(0).max(100).optional(),
        invoicePrefix: z.string().min(1).max(30).optional(),
        paymentGateway: z.enum(['Razorpay', 'Stripe', 'MockGateway']).optional(),
        autoInvoice: z.boolean().optional(),
      })
      .strict()
      .optional(),
    ocppConfig: z
      .object({
        endpointUrl: z.string().url().optional(),
        heartbeatIntervalSec: z.number().int().min(10).max(3600).optional(),
        meterValueIntervalSec: z.number().int().min(5).max(3600).optional(),
        simulationEnabled: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one organization field is required');

export const createUserSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(100),
  role: z.enum(organizationRoleList),
  phone: z.string().max(40).optional(),
  timezone: z.string().min(2).max(60).optional(),
});

export const updateUserSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    email: z.string().email().optional(),
    role: z.enum(organizationRoleList).optional(),
    phone: z.string().max(40).optional(),
    timezone: z.string().min(2).max(60).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one user field is required');

export const updateUserStatusSchema = z.object({
  status: z.enum(['Active', 'Suspended']),
});
