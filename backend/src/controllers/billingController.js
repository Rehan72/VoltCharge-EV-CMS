import { Invoice, Payment, Transaction, Wallet } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { buildSearchFilter, parsePagination, parseSort } from '../utils/queryHelpers.js';
import { processRefund } from '../services/billingService.js';
import { recordAudit } from '../services/auditService.js';
import { ROLES } from '../constants/roles.js';
import {
  createWalletTopUpOrder,
  getWalletTopUpStatus,
  handleRazorpayWebhook,
  verifyWalletTopUp,
} from '../services/walletTopUpService.js';

export const listTransactions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const sort = parseSort(req.query, { processedAt: -1 }, ['processedAt', 'amount', 'status']);

  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.driverScopeId) filter.driverId = req.driverScopeId;
  if (req.query.status) filter.status = req.query.status;
  if (req.query.paymentMethod) filter.paymentMethod = req.query.paymentMethod;
  if (req.query.type) filter.type = req.query.type;

  if (req.query.startDate || req.query.endDate) {
    filter.processedAt = {};
    if (req.query.startDate) filter.processedAt.$gte = new Date(req.query.startDate);
    if (req.query.endDate) filter.processedAt.$lte = new Date(req.query.endDate);
  }

  const searchFilter = buildSearchFilter(req.query.search, ['transactionRef', 'description']);
  if (searchFilter) Object.assign(filter, searchFilter);

  const [items, total] = await Promise.all([
    Transaction.find(filter)
      .populate('driverId', 'name driverCode email')
      .populate('fleetId', 'name code')
      .populate('sessionId', 'sessionId energyConsumedKwh')
      .populate('paymentId', 'status refundedAmount gatewayPaymentId')
      .populate('invoiceId', 'invoiceNumber status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

export const listPayments = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.method) filter.method = req.query.method;

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('driverId', 'name driverCode')
      .populate('sessionId', 'sessionId')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

export const refundPayment = asyncHandler(async (req, res) => {
  const result = await processRefund({
    organizationId: req.tenantId,
    paymentId: req.params.id,
    amount: req.body.amount,
    reason: req.body.reason,
  });

  await recordAudit({
    organizationId: req.tenantId,
    user: req.user,
    action: 'PAYMENT_REFUNDED',
    resourceType: 'Payment',
    resourceId: req.params.id,
    details: { amount: result.refundTransaction.amount, reason: req.body.reason },
  });

  return ApiResponse.success(res, result, 'Refund processed successfully');
});

export const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = { organizationId: req.tenantId };
  if (req.fleetScopeId) filter.fleetId = req.fleetScopeId;
  if (req.driverScopeId) filter.driverId = req.driverScopeId;
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    Invoice.find(filter)
      .populate('driverId', 'name email driverCode')
      .populate('fleetId', 'name companyName code')
      .populate('sessionId', 'sessionId startTime endTime energyConsumedKwh')
      .sort({ issuedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return ApiResponse.paginated(res, items, total, page, limit);
});

export const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findOne({ _id: req.params.id, organizationId: req.tenantId })
    .populate('organizationId', 'name code address contactEmail taxId')
    .populate('driverId', 'name email phone driverCode')
    .populate('fleetId', 'name companyName contactEmail')
    .populate('sessionId')
    .lean();
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  return ApiResponse.success(res, invoice);
});

export const listWallets = asyncHandler(async (req, res) => {
  const filter = { organizationId: req.tenantId };
  if (req.user.role === ROLES.DRIVER) {
    if (!req.driverScopeId) throw new ApiError(403, 'Driver account is not linked to a wallet.');
    filter.driverId = req.driverScopeId;
  }
  const wallets = await Wallet.find(filter)
    .populate('driverId', 'name driverCode email')
    .populate('fleetId', 'name code')
    .lean();
  return ApiResponse.success(res, wallets);
});

function walletScope(req) {
  const filter = { _id: req.params.id, organizationId: req.tenantId };
  if (req.user.role === ROLES.DRIVER) {
    if (!req.driverScopeId) throw new ApiError(403, 'Driver account is not linked to a wallet.');
    filter.driverId = req.driverScopeId;
  }
  return filter;
}

async function requireScopedWallet(req) {
  const wallet = await Wallet.findOne(walletScope(req)).select('_id').lean();
  if (!wallet) throw new ApiError(404, 'Wallet not found.');
  return wallet;
}

export const createWalletTopUp = asyncHandler(async (req, res) => {
  const wallet = await Wallet.findOne(walletScope(req)).lean();
  if (!wallet) throw new ApiError(404, 'Wallet not found.');
  if (wallet.status !== 'Active') throw new ApiError(409, 'This wallet is frozen.');

  const order = await createWalletTopUpOrder({
    wallet,
    amount: req.body.amount,
    user: req.user,
  });
  return ApiResponse.success(res, order, 'Razorpay order created', 201);
});

export const verifyWalletTopUpPayment = asyncHandler(async (req, res) => {
  await requireScopedWallet(req);
  const result = await verifyWalletTopUp({
    organizationId: req.tenantId,
    walletId: req.params.id,
    ...req.body,
  });
  return ApiResponse.success(res, {
    paymentId: result.payment._id,
    status: result.payment.status,
    balance: result.wallet?.balance,
  });
});

export const getWalletTopUpPaymentStatus = asyncHandler(async (req, res) => {
  await requireScopedWallet(req);
  const result = await getWalletTopUpStatus({
    organizationId: req.tenantId,
    walletId: req.params.id,
    paymentId: req.params.paymentId,
  });
  return ApiResponse.success(res, result);
});

export const walletTopUp = asyncHandler(async () => {
  throw new ApiError(
    410,
    'Direct wallet credits are disabled. Create and verify a Razorpay checkout order instead.'
  );
});

export const razorpayWebhook = asyncHandler(async (req, res) => {
  const result = await handleRazorpayWebhook(req.body, req.get('x-razorpay-signature'));
  return ApiResponse.success(res, result, 'Webhook received');
});
