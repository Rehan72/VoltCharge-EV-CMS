import mongoose, { Schema } from 'mongoose';
import bcrypt from 'bcryptjs';
import { ROLE_LIST, ROLES } from '../constants/roles.js';
import { CURRENCIES } from '../constants/statuses.js';

/* ===================== SUBSCRIPTION PLAN ===================== */
const subscriptionPlanSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true },
    tier: { type: String, enum: ['Starter', 'Growth', 'Enterprise', 'DriverPass'], required: true },
    monthlyPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    maxChargers: { type: Number, default: 100 },
    maxLocations: { type: Number, default: 25 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    features: [{ type: String }],
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const SubscriptionPlan = mongoose.model('SubscriptionPlan', subscriptionPlanSchema);

/* ===================== ORGANIZATION (TENANT) ===================== */
const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    logoUrl: { type: String, trim: true },
    brandColor: { type: String, default: '#0d9488' },
    planId: { type: Schema.Types.ObjectId, ref: 'SubscriptionPlan', default: null },
    plan: { type: String, enum: ['Starter', 'Growth', 'Enterprise'], default: 'Enterprise' },
    defaultCurrency: { type: String, enum: CURRENCIES, default: 'INR' },
    defaultTimezone: { type: String, default: 'Asia/Kolkata' },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    address: { type: String, trim: true },
    taxId: { type: String, trim: true },
    billingConfig: {
      gstRatePercent: { type: Number, default: 18, min: 0, max: 100 },
      serviceChargePercent: { type: Number, default: 2, min: 0, max: 100 },
      invoicePrefix: { type: String, default: 'VC-INV' },
      paymentGateway: { type: String, enum: ['Razorpay', 'Stripe', 'MockGateway'], default: 'Razorpay' },
      autoInvoice: { type: Boolean, default: true },
    },
    ocppConfig: {
      endpointUrl: { type: String, default: 'ws://localhost:9220/ocpp' },
      heartbeatIntervalSec: { type: Number, default: 60 },
      meterValueIntervalSec: { type: Number, default: 30 },
      simulationEnabled: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['Active', 'Suspended', 'Trial'], default: 'Active' },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
export const Organization = mongoose.model('Organization', organizationSchema);

/* ===================== PERMISSION & ROLE ===================== */
const permissionSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    module: { type: String, required: true, trim: true },
    action: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
  },
  { timestamps: true }
);
export const Permission = mongoose.model('Permission', permissionSchema);

const roleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', index: true, default: null },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    permissions: [{ type: String }],
    isSystem: { type: Boolean, default: false },
  },
  { timestamps: true }
);
roleSchema.index({ organizationId: 1, name: 1 }, { unique: true });
export const Role = mongoose.model('Role', roleSchema);

/* ===================== USER & REFRESH TOKEN ===================== */
const userSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6, select: false },
    role: { type: String, enum: ROLE_LIST, default: ROLES.DRIVER, index: true },
    roleRef: { type: Schema.Types.ObjectId, ref: 'Role' },
    customPermissions: [{ type: String }],
    phone: { type: String, trim: true },
    avatar: { type: String },
    timezone: { type: String, default: 'Asia/Kolkata' },
    assignedLocationIds: [{ type: Schema.Types.ObjectId, ref: 'Location' }],
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    notificationPreferences: {
      inApp: { type: Boolean, default: true },
      emailAlerts: { type: Boolean, default: true },
      smsAlerts: { type: Boolean, default: false },
      pushAlerts: { type: Boolean, default: true },
      faultAlerts: { type: Boolean, default: true },
      sessionUpdates: { type: Boolean, default: true },
      billingAlerts: { type: Boolean, default: true },
    },
    status: { type: String, enum: ['Active', 'Invited', 'Suspended'], default: 'Active' },
    lastLoginAt: { type: Date },
    loginHistory: [
      {
        at: { type: Date, default: Date.now },
        ip: String,
        userAgent: String,
      },
    ],
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function (candidate: string) {
  return bcrypt.compare(candidate, this.password);
};
export const User = mongoose.model('User', userSchema);

const refreshTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, index: true },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
    createdByIp: { type: String },
  },
  { timestamps: true }
);
export const RefreshToken = mongoose.model('RefreshToken', refreshTokenSchema);
