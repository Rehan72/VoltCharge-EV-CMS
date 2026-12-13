import { z } from 'zod';
import { ROLE_LIST } from '../constants/roles.js';

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export const registerSchema = z.object({
  organizationName: z.string().min(2).max(100),
  name: z.string().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  phone: z.string().optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(32),
});

export const logoutSchema = refreshSchema;

export const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().optional(),
  timezone: z.string().min(2).max(60).optional(),
  notificationPreferences: z
    .object({
      emailAlerts: z.boolean().optional(),
      faultAlerts: z.boolean().optional(),
      sessionUpdates: z.boolean().optional(),
      billingAlerts: z.boolean().optional(),
    })
    .optional(),
});
