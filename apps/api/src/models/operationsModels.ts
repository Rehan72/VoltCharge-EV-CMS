import mongoose, { Schema } from 'mongoose';
import {
  CONNECTOR_STANDARDS,
  CURRENCIES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  RESERVATION_STATUSES,
  SESSION_STATUSES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  WORK_ORDER_STATUSES,
} from '../constants/statuses.js';

/* ===================== TARIFF, RULE & PROMOTION ===================== */
const tariffSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    version: { type: Number, default: 1 },
    description: { type: String, trim: true },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    scopeType: { type: String, enum: ['Organization', 'Location', 'Charger', 'Connector'], default: 'Organization' },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', default: null },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', default: null },
    connectorId: { type: Schema.Types.ObjectId, ref: 'Connector', default: null },
    energyPricePerKwh: { type: Number, required: true, min: 0 },
    timePricePerMinute: { type: Number, default: 0, min: 0 },
    sessionStartFee: { type: Number, default: 0, min: 0 },
    fixedChargingFee: { type: Number, default: 0, min: 0 },
    parkingFeePerMinute: { type: Number, default: 0, min: 0 },
    idleFeePerMinute: { type: Number, default: 0, min: 0 },
    idleGracePeriodMinutes: { type: Number, default: 15, min: 0 },
    taxRatePercent: { type: Number, default: 18, min: 0, max: 100 },
    serviceChargePercent: { type: Number, default: 0, min: 0, max: 100 },
    fleetDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    membershipDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    effectiveFrom: { type: Date, required: true, default: Date.now },
    effectiveTo: { type: Date, default: null },
    isDefault: { type: Boolean, default: false },
    status: { type: String, enum: ['Active', 'Inactive', 'Scheduled'], default: 'Active', index: true },
  },
  { timestamps: true }
);
tariffSchema.index({ organizationId: 1, code: 1 }, { unique: true });
export const Tariff = mongoose.model('Tariff', tariffSchema);

const tariffRuleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    tariffId: { type: Schema.Types.ObjectId, ref: 'Tariff', required: true, index: true },
    name: { type: String, required: true, trim: true },
    dayType: { type: String, enum: ['All', 'Weekday', 'Weekend'], default: 'All' },
    startTime: { type: String, required: true, default: '00:00' },
    endTime: { type: String, required: true, default: '23:59' },
    rateType: { type: String, enum: ['Peak', 'OffPeak', 'Standard'], default: 'Standard' },
    energyPricePerKwh: { type: Number, min: 0 },
    timePricePerMinute: { type: Number, min: 0 },
    multiplier: { type: Number, default: 1, min: 0.1, max: 10 },
    priority: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
export const TariffRule = mongoose.model('TariffRule', tariffRuleSchema);

const promotionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    title: { type: String, required: true, trim: true },
    discountType: { type: String, enum: ['Percentage', 'Flat'], default: 'Percentage' },
    discountValue: { type: Number, required: true, min: 0 },
    maxDiscountAmount: { type: Number, default: 200 },
    validFrom: { type: Date, default: Date.now },
    validTo: { type: Date, required: true },
    usageLimit: { type: Number, default: 1000 },
    usedCount: { type: Number, default: 0 },
    status: { type: String, enum: ['Active', 'Paused', 'Expired'], default: 'Active' },
  },
  { timestamps: true }
);
promotionSchema.index({ organizationId: 1, code: 1 }, { unique: true });
export const Promotion = mongoose.model('Promotion', promotionSchema);

/* ===================== FLEET, DRIVER, VEHICLE, RFID ===================== */
const fleetSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    companyName: { type: String, required: true, trim: true },
    contactName: { type: String, required: true, trim: true },
    contactEmail: { type: String, required: true, lowercase: true, trim: true },
    contactPhone: { type: String, trim: true },
    billingCycle: { type: String, enum: ['Weekly', 'Monthly', 'Prepaid'], default: 'Monthly' },
    discountPercent: { type: Number, default: 10, min: 0, max: 100 },
    monthlyBudget: { type: Number, default: 100000, min: 0 },
    spendingLimitPerSession: { type: Number, default: 5000, min: 0 },
    managerUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['Active', 'Suspended', 'Inactive'], default: 'Active' },
  },
  { timestamps: true }
);
fleetSchema.index({ organizationId: 1, code: 1 }, { unique: true });
export const Fleet = mongoose.model('Fleet', fleetSchema);

const driverSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    driverCode: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    licenseNumber: { type: String, trim: true },
    membershipTier: { type: String, enum: ['Standard', 'Silver', 'Gold', 'Enterprise'], default: 'Standard' },
    favoriteLocationIds: [{ type: Schema.Types.ObjectId, ref: 'Location' }],
    status: { type: String, enum: ['Active', 'Suspended', 'Inactive'], default: 'Active' },
    totalEnergyKwh: { type: Number, default: 0, min: 0 },
    totalSessions: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);
driverSchema.index({ organizationId: 1, driverCode: 1 }, { unique: true });
export const Driver = mongoose.model('Driver', driverSchema);

const vehicleSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    make: { type: String, required: true, trim: true },
    model: { type: String, required: true, trim: true },
    year: { type: Number, default: 2025 },
    vin: { type: String, trim: true, uppercase: true },
    licensePlate: { type: String, required: true, trim: true, uppercase: true },
    batteryCapacityKwh: { type: Number, required: true, min: 5 },
    maxAcPowerKw: { type: Number, default: 11 },
    maxDcPowerKw: { type: Number, default: 150 },
    supportedConnectors: [{ type: String, enum: CONNECTOR_STANDARDS }],
    status: { type: String, enum: ['Active', 'Inactive', 'Maintenance'], default: 'Active' },
  },
  { timestamps: true }
);
vehicleSchema.index({ organizationId: 1, licensePlate: 1 }, { unique: true });
export const Vehicle = mongoose.model('Vehicle', vehicleSchema);

const rfidCardSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    uid: { type: String, required: true, trim: true, uppercase: true },
    cardNumber: { type: String, required: true, trim: true },
    label: { type: String, trim: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null },
    status: { type: String, enum: ['Active', 'Blocked', 'Expired', 'Lost'], default: 'Active' },
    issuedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date },
    lastUsedAt: { type: Date },
  },
  { timestamps: true }
);
rfidCardSchema.index({ organizationId: 1, uid: 1 }, { unique: true });
export const RFIDCard = mongoose.model('RFIDCard', rfidCardSchema);

/* ===================== CHARGING SESSION & SEPARATE METER VALUE COLLECTION ===================== */
const tariffSnapshotSchema = new Schema(
  {
    tariffId: { type: Schema.Types.ObjectId, ref: 'Tariff' },
    name: String,
    code: String,
    version: { type: Number, default: 1 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    energyPricePerKwh: Number,
    timePricePerMinute: Number,
    sessionStartFee: Number,
    fixedChargingFee: Number,
    parkingFeePerMinute: Number,
    idleFeePerMinute: Number,
    idleGracePeriodMinutes: Number,
    taxRatePercent: Number,
    serviceChargePercent: Number,
    appliedDiscountPercent: Number,
    appliedRuleName: String,
    capturedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const costBreakdownSchema = new Schema(
  {
    energyCost: { type: Number, default: 0 },
    timeCost: { type: Number, default: 0 },
    sessionStartFee: { type: Number, default: 0 },
    fixedChargingFee: { type: Number, default: 0 },
    parkingFee: { type: Number, default: 0 },
    idleFee: { type: Number, default: 0 },
    subtotal: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    serviceCharge: { type: Number, default: 0 },
    taxAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
  },
  { _id: false }
);

const chargingSessionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true, index: true },
    evseId: { type: Schema.Types.ObjectId, ref: 'EVSE', required: true, index: true },
    connectorId: { type: Schema.Types.ObjectId, ref: 'Connector', required: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    rfidCardId: { type: Schema.Types.ObjectId, ref: 'RFIDCard', default: null },
    tariffId: { type: Schema.Types.ObjectId, ref: 'Tariff', required: true },
    sessionId: { type: String, required: true, trim: true, uppercase: true },
    transactionId: { type: String, required: true, trim: true, uppercase: true },
    startTime: { type: Date, required: true, default: Date.now, index: true },
    endTime: { type: Date, default: null },
    meterStartKwh: { type: Number, required: true, min: 0, default: 0 },
    meterStopKwh: { type: Number, min: 0, default: null },
    energyConsumedKwh: { type: Number, default: 0, min: 0 },
    currentPowerKw: { type: Number, default: 0, min: 0 },
    stateOfChargePercent: { type: Number, min: 0, max: 100, default: 25 },
    durationMinutes: { type: Number, default: 0, min: 0 },
    parkingMinutes: { type: Number, default: 0, min: 0 },
    idleMinutes: { type: Number, default: 0, min: 0 },
    tariffSnapshot: { type: tariffSnapshotSchema, required: true },
    costBreakdown: { type: costBreakdownSchema, default: () => ({}) },
    paymentMethod: { type: String, default: 'Wallet' },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    status: { type: String, enum: SESSION_STATUSES, default: 'Active', index: true },
    stopReason: { type: String, trim: true },
    errorCode: { type: String, trim: true },
    errorMessage: { type: String, trim: true },
    authMethod: { type: String, enum: ['App', 'RFID', 'QR', 'Remote', 'PlugAndCharge'], default: 'App' },
    isSimulated: { type: Boolean, default: false },
  },
  { timestamps: true }
);
chargingSessionSchema.index({ organizationId: 1, sessionId: 1 }, { unique: true });
chargingSessionSchema.index(
  { connectorId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['Preparing', 'Active', 'Suspended'] } } }
);
export const ChargingSession = mongoose.model('ChargingSession', chargingSessionSchema);

// Dedicated MeterValue collection (avoids unbounded array inside ChargingSession!)
const meterValueSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChargingSession', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true },
    connectorId: { type: Schema.Types.ObjectId, ref: 'Connector', required: true },
    timestamp: { type: Date, required: true, default: Date.now, index: true },
    energyImportKwh: { type: Number, required: true, min: 0 },
    powerActiveKw: { type: Number, required: true, min: 0 },
    currentImportA: { type: Number, default: 0 },
    voltageV: { type: Number, default: 400 },
    socPercent: { type: Number, min: 0, max: 100 },
    isSimulated: { type: Boolean, default: false },
  },
  { timestamps: false }
);
meterValueSchema.index({ sessionId: 1, timestamp: -1 });
export const MeterValue = mongoose.model('MeterValue', meterValueSchema);

/* ===================== RESERVATION, WALLET, PAYMENT, INVOICE ===================== */
const reservationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true },
    evseId: { type: Schema.Types.ObjectId, ref: 'EVSE', required: true },
    connectorId: { type: Schema.Types.ObjectId, ref: 'Connector', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
    vehicleId: { type: Schema.Types.ObjectId, ref: 'Vehicle', default: null },
    reservationCode: { type: String, required: true, uppercase: true },
    startTime: { type: Date, required: true, index: true },
    endTime: { type: Date, required: true, index: true },
    expiresAt: { type: Date, required: true },
    reservationFee: { type: Number, default: 50, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    cancellationPolicy: { type: String, default: 'Free cancellation up to 15 minutes before start.' },
    status: { type: String, enum: RESERVATION_STATUSES, default: 'Confirmed', index: true },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, trim: true },
  },
  { timestamps: true }
);
reservationSchema.index({ organizationId: 1, reservationCode: 1 }, { unique: true });
export const Reservation = mongoose.model('Reservation', reservationSchema);

const walletSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    balance: { type: Number, default: 0, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    autoTopUp: { type: Boolean, default: false },
    status: { type: String, enum: ['Active', 'Frozen'], default: 'Active' },
  },
  { timestamps: true }
);
export const Wallet = mongoose.model('Wallet', walletSchema);

const walletTransactionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    walletId: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true, index: true },
    transactionRef: { type: String, required: true, uppercase: true },
    type: {
      type: String,
      enum: ['SessionCharge', 'WalletTopUp', 'ReservationFee', 'Refund', 'FleetSettlement'],
      required: true,
    },
    direction: { type: String, enum: ['Credit', 'Debit'], required: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null, index: true },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null, index: true },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    amount: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, default: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    status: { type: String, enum: ['Pending', 'Completed', 'Failed', 'Refunded'], default: 'Completed' },
    description: { type: String },
    processedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);
walletTransactionSchema.index({ organizationId: 1, transactionRef: 1 }, { unique: true });
export const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);

const paymentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    idempotencyKey: { type: String, sparse: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    gateway: { type: String, default: 'Razorpay' },
    gatewayPaymentId: { type: String },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'Pending', index: true },
    failureReason: { type: String },
    refundedAmount: { type: Number, default: 0 },
    refundReason: { type: String },
    webhookVerified: { type: Boolean, default: false },
  },
  { timestamps: true }
);
paymentSchema.index({ organizationId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
export const Payment = mongoose.model('Payment', paymentSchema);

const invoiceSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    invoiceNumber: { type: String, required: true, uppercase: true },
    driverId: { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
    fleetId: { type: Schema.Types.ObjectId, ref: 'Fleet', default: null },
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChargingSession', default: null },
    billingPeriodStart: { type: Date },
    billingPeriodEnd: { type: Date },
    lineItems: [
      {
        description: String,
        quantity: Number,
        unit: String,
        unitPrice: Number,
        amount: Number,
      },
    ],
    subtotal: { type: Number, required: true },
    discountTotal: { type: Number, default: 0 },
    serviceCharge: { type: Number, default: 0 },
    taxRatePercent: { type: Number, default: 18 },
    taxAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    currency: { type: String, enum: CURRENCIES, default: 'INR' },
    status: { type: String, enum: INVOICE_STATUSES, default: 'Issued' },
    issuedAt: { type: Date, default: Date.now },
    dueAt: { type: Date },
    paidAt: { type: Date },
  },
  { timestamps: true }
);
invoiceSchema.index({ organizationId: 1, invoiceNumber: 1 }, { unique: true });
export const Invoice = mongoose.model('Invoice', invoiceSchema);

/* ===================== MAINTENANCE, ENERGY, NOTIFICATION, AUDIT ===================== */
const maintenanceTicketSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    ticketNumber: { type: String, required: true, uppercase: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: {
      type: String,
      enum: ['Hardware', 'Firmware', 'Network', 'Electrical', 'Connector', 'Preventive'],
      default: 'Hardware',
    },
    priority: { type: String, enum: TICKET_PRIORITIES, default: 'Medium' },
    status: { type: String, enum: TICKET_STATUSES, default: 'Open' },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    slaTargetAt: { type: Date },
    resolvedAt: { type: Date },
    downtimeMinutes: { type: Number, default: 0 },
  },
  { timestamps: true }
);
maintenanceTicketSchema.index({ organizationId: 1, ticketNumber: 1 }, { unique: true });
export const MaintenanceTicket = mongoose.model('MaintenanceTicket', maintenanceTicketSchema);

const workOrderSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    workOrderNumber: { type: String, required: true, uppercase: true },
    ticketId: { type: Schema.Types.ObjectId, ref: 'MaintenanceTicket', default: null },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', required: true },
    technicianId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    technicianName: { type: String, required: true },
    technicianPhone: { type: String },
    title: { type: String, required: true },
    instructions: { type: String },
    scheduledDate: { type: Date, required: true },
    completedDate: { type: Date, default: null },
    status: { type: String, enum: WORK_ORDER_STATUSES, default: 'Scheduled' },
    partsUsed: [{ type: String }],
    laborCost: { type: Number, default: 0 },
  },
  { timestamps: true }
);
workOrderSchema.index({ organizationId: 1, workOrderNumber: 1 }, { unique: true });
export const WorkOrder = mongoose.model('WorkOrder', workOrderSchema);

const energyRecordSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    chargerId: { type: Schema.Types.ObjectId, ref: 'Charger', default: null },
    timestamp: { type: Date, required: true, default: Date.now, index: true },
    activePowerKw: { type: Number, required: true, min: 0 },
    energyDeliveredKwh: { type: Number, required: true, min: 0 },
    gridImportKw: { type: Number, default: 0 },
    solarGenerationKw: { type: Number, default: 0 },
    voltage: { type: Number, default: 400 },
    current: { type: Number, default: 0 },
    loadFactorPercent: { type: Number, default: 0 },
  },
  { timestamps: true }
);
export const EnergyRecord = mongoose.model('EnergyRecord', energyRecordSchema);

const notificationSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    title: { type: String, required: true },
    message: { type: String, required: true },
    channel: { type: String, enum: ['InApp', 'Email', 'SMS', 'Push'], default: 'InApp' },
    type: {
      type: String,
      enum: ['Session', 'ChargerFault', 'Billing', 'Maintenance', 'Reservation', 'System'],
      default: 'System',
    },
    severity: { type: String, enum: ['info', 'warning', 'error', 'success'], default: 'info' },
    isRead: { type: Boolean, default: false },
    link: { type: String },
  },
  { timestamps: true }
);
export const Notification = mongoose.model('Notification', notificationSchema);

const auditLogSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    actorName: { type: String },
    actorEmail: { type: String },
    actorRole: { type: String },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, required: true, index: true },
    resourceId: { type: String },
    details: { type: Schema.Types.Mixed, default: {} },
    ipAddress: { type: String },
    status: { type: String, enum: ['Success', 'Failed'], default: 'Success' },
  },
  { timestamps: true }
);
export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
