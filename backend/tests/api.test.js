import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedDatabaseIfEmpty } from '../src/seeds/seedData.js';
import {
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EVSE,
  Location,
  Notification,
  Organization,
  Payment,
  Promotion,
  RefreshToken,
  Tariff,
  TariffAssignment,
  TaxConfiguration,
  Transaction,
  User,
  Wallet,
} from '../src/models/index.js';

let app;
let adminToken;
let driverToken;
let apexToken;
let supportToken;
let siteManagerToken;

beforeAll(async () => {
  await connectDatabase({ forceMemory: true });
  await seedDatabaseIfEmpty();
  app = createApp();

  const [adminRes, driverRes, apexRes, supportRes, siteManagerRes] = await Promise.all([
    request(app).post('/api/v1/auth/login').send({
      email: 'admin@voltcharge.io',
      password: 'Password@123',
    }),
    request(app).post('/api/v1/auth/login').send({
      email: 'driver@voltcharge.io',
      password: 'Password@123',
    }),
    request(app).post('/api/v1/auth/login').send({
      email: 'admin@apexev.ae',
      password: 'Password@123',
    }),
    request(app).post('/api/v1/auth/login').send({
      email: 'support@voltcharge.io',
      password: 'Password@123',
    }),
    request(app).post('/api/v1/auth/login').send({
      email: 'site@voltcharge.io',
      password: 'Password@123',
    }),
  ]);

  adminToken = adminRes.body.data.token;
  driverToken = driverRes.body.data.token;
  apexToken = apexRes.body.data.token;
  supportToken = supportRes.body.data.token;
  siteManagerToken = siteManagerRes.body.data.token;
}, 30000);

afterAll(async () => {
  await disconnectDatabase();
});

describe('VoltCharge Enterprise EV CMS API', () => {
  it('preserves existing tenant data when persistent development startup checks for demo data', async () => {
    const organizationsBefore = await Organization.find().select('slug').sort({ slug: 1 }).lean();
    expect(await seedDatabaseIfEmpty()).toBe(false);
    const organizationsAfter = await Organization.find().select('slug').sort({ slug: 1 }).lean();
    expect(organizationsAfter).toEqual(organizationsBefore);
  });

  it('creates wallet orders and credits only captured Razorpay payments once', async () => {
    const driverUser = await User.findOne({ email: 'driver@voltcharge.io' });
    const wallet = await Wallet.findOne({ driverId: driverUser.driverId });
    const otherWallet = await Wallet.findOne({
      organizationId: wallet.organizationId,
      driverId: { $ne: driverUser.driverId },
    });
    const initialBalance = wallet.balance;
    const previousCredentials = {
      razorpayKeyId: env.razorpayKeyId,
      razorpayKeySecret: env.razorpayKeySecret,
      razorpayWebhookSecret: env.razorpayWebhookSecret,
    };
    const fetchMock = vi.fn();
    env.razorpayKeyId = 'rzp_test_voltcharge';
    env.razorpayKeySecret = 'test-secret';
    env.razorpayWebhookSecret = 'test-webhook-secret';
    vi.stubGlobal('fetch', fetchMock);

    const providerResponse = (body) => ({
      ok: true,
      text: async () => JSON.stringify(body),
    });

    try {
      const invalidAmount = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/orders`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ amount: 1.005 });
      expect(invalidAmount.status).toBe(422);

      fetchMock.mockResolvedValueOnce(providerResponse({
        id: 'order_wallettopup001',
        amount: 12345,
        currency: 'INR',
      }));
      const orderResponse = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/orders`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ amount: 123.45 });
      expect(orderResponse.status).toBe(201);
      const { paymentId, orderId } = orderResponse.body.data;

      const invalidSignature = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/verify`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({
          paymentId,
          orderId,
          razorpayPaymentId: 'pay_walletcapture001',
          signature: '0'.repeat(64),
        });
      expect(invalidSignature.status).toBe(400);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      const signature = crypto
        .createHmac('sha256', env.razorpayKeySecret)
        .update(`${orderId}|pay_walletcapture001`)
        .digest('hex');
      fetchMock.mockResolvedValueOnce(providerResponse({
        id: 'pay_walletcapture001',
        order_id: orderId,
        amount: 12345,
        currency: 'INR',
        status: 'captured',
        method: 'upi',
      }));
      const verificationPayload = {
        paymentId,
        orderId,
        razorpayPaymentId: 'pay_walletcapture001',
        signature,
      };
      const verified = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/verify`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send(verificationPayload);
      expect(verified.status).toBe(200);
      expect(verified.body.data.status).toBe('Captured');

      const repeatedVerification = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/verify`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send(verificationPayload);
      expect(repeatedVerification.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const refreshedWallet = await Wallet.findById(wallet._id);
      expect(refreshedWallet.balance).toBeCloseTo(initialBalance + 123.45);
      expect(await Transaction.countDocuments({ paymentId })).toBe(1);

      const otherWalletStatus = await request(app)
        .get(`/api/v1/wallets/${otherWallet._id}/top-up/${paymentId}`)
        .set('Authorization', `Bearer ${driverToken}`);
      expect(otherWalletStatus.status).toBe(404);

      const legacyTopUp = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ amount: 100 });
      expect(legacyTopUp.status).toBe(410);

      fetchMock.mockResolvedValueOnce(providerResponse({
        id: 'order_walletwebhook001',
        amount: 555,
        currency: 'INR',
      }));
      const webhookOrder = await request(app)
        .post(`/api/v1/wallets/${wallet._id}/top-up/orders`)
        .set('Authorization', `Bearer ${driverToken}`)
        .send({ amount: 5.55 });
      expect(webhookOrder.status).toBe(201);
      const webhookPaymentId = webhookOrder.body.data.paymentId;
      const webhookPayload = Buffer.from(JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_walletwebhook001',
              order_id: 'order_walletwebhook001',
              amount: 555,
              currency: 'INR',
              status: 'captured',
              method: 'card',
            },
          },
        },
      }));
      const webhookSignature = crypto
        .createHmac('sha256', env.razorpayWebhookSecret)
        .update(webhookPayload)
        .digest('hex');

      const invalidWebhook = await request(app)
        .post('/api/v1/webhooks/razorpay')
        .set('Content-Type', 'application/json')
        .set('x-razorpay-signature', '0'.repeat(64))
        .send(webhookPayload.toString('utf8'));
      expect(invalidWebhook.status).toBe(400);

      for (let attempt = 0; attempt < 2; attempt += 1) {
        const webhook = await request(app)
          .post('/api/v1/webhooks/razorpay')
          .set('Content-Type', 'application/json')
          .set('x-razorpay-signature', webhookSignature)
          .send(webhookPayload.toString('utf8'));
        expect(webhook.status, JSON.stringify(webhook.body)).toBe(200);
      }

      expect((await Wallet.findById(wallet._id)).balance).toBeCloseTo(initialBalance + 129);
      expect(await Transaction.countDocuments({ paymentId: webhookPaymentId })).toBe(1);
      const webhookPayment = await Payment.findById(webhookPaymentId);
      expect(webhookPayment.status).toBe('Captured');
    } finally {
      vi.unstubAllGlobals();
      Object.assign(env, previousCredentials);
    }
  });

  it('returns tenant-scoped map aggregates and permission-aware global search results', async () => {
    const admin = await User.findOne({ email: 'admin@voltcharge.io' });
    const location = await Location.findOne({ organizationId: admin.organizationId });
    const expectedPorts = await Connector.countDocuments({
      organizationId: admin.organizationId,
      locationId: location._id,
    });

    const mapResponse = await request(app)
      .get('/api/v1/locations/map-data')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(mapResponse.status).toBe(200);
    const mapLocation = mapResponse.body.data.items.find((item) => item._id === location._id.toString());
    expect(mapLocation.stats.totalPorts).toBe(expectedPorts);

    const searchResponse = await request(app)
      .get(`/api/v1/search?q=${encodeURIComponent(location.siteId)}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(searchResponse.status).toBe(200);
    expect(searchResponse.body.data.results.locations.some((item) => item.id === location._id.toString())).toBe(true);

    const otherTenantResponse = await request(app)
      .get(`/api/v1/search?q=${encodeURIComponent(location.siteId)}`)
      .set('Authorization', `Bearer ${apexToken}`);
    expect(otherTenantResponse.status).toBe(200);
    expect(otherTenantResponse.body.data.results.locations.some((item) => item.id === location._id.toString())).toBe(false);
  });

  it('creates tenant-scoped tariff plans, tax, promotions, assignments, and calculates pricing on the server', async () => {
    const now = new Date();
    const tariffResponse = await request(app)
      .post('/api/v1/tariffs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Phase 4 API tariff',
        code: `P4-${Date.now()}`,
        currency: 'INR',
        billingMethod: 'Energy',
        timezone: 'Asia/Kolkata',
        energyPricePerKwh: 10,
        timePricePerMinute: 0,
        sessionStartFee: 0,
        fixedChargingFee: 0,
        parkingFeePerMinute: 0,
        idleFeePerMinute: 0,
        idleGracePeriodMinutes: 0,
        minimumChargingFee: 0,
        taxRatePercent: 0,
        serviceChargePercent: 0,
        pricingComponents: {
          energy: true,
          time: false,
          sessionStart: false,
          fixedSession: false,
          parking: false,
          idle: false,
          minimum: false,
          maximum: false,
        },
        effectiveFrom: now.toISOString(),
      });
    expect(tariffResponse.status).toBe(201);
    expect(tariffResponse.body.data.status).toBe('Draft');
    const tariffId = tariffResponse.body.data._id;

    const forbiddenManage = await request(app)
      .post('/api/v1/tariffs')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ name: 'Driver tariff', code: 'DRIVER-PLAN', energyPricePerKwh: 1 });
    expect(forbiddenManage.status).toBe(403);

    const taxResponse = await request(app)
      .post('/api/v1/tax-configurations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Phase 4 GST',
        code: `GST-${Date.now()}`,
        taxType: 'GST',
        ratePercent: 20,
        taxInclusive: false,
        appliesTo: [],
        priority: 10,
        effectiveFrom: now.toISOString(),
        status: 'Active',
      });
    expect(taxResponse.status).toBe(201);
    const taxId = taxResponse.body.data._id;

    const promotionResponse = await request(app)
      .post('/api/v1/promotions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Phase 4 ten percent',
        code: `SAVE-${Date.now()}`,
        discountType: 'Percentage',
        value: 10,
        currency: 'INR',
        minimumTransactionAmount: 0,
        startsAt: now.toISOString(),
        status: 'Active',
      });
    expect(promotionResponse.status).toBe(201);
    const promotionCode = promotionResponse.body.data.code;

    const updateResponse = await request(app)
      .patch(`/api/v1/tariffs/${tariffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ taxConfigurationIds: [taxId] });
    expect(updateResponse.status).toBe(200);
    expect(updateResponse.body.data.version).toBe(2);
    expect((await request(app)
      .post(`/api/v1/tariffs/${tariffId}/activate`)
      .set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);

    const overnightRule = await request(app)
      .post('/api/v1/tariffs/rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tariffId,
        name: 'Weekday overnight rate',
        dayType: 'Weekday',
        startTime: '23:00',
        endTime: '02:00',
        timezone: 'UTC',
        priority: 7,
        effectiveFrom: now.toISOString(),
      });
    expect(overnightRule.status).toBe(201);
    const overlappingRule = await request(app)
      .post('/api/v1/tariffs/rules')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tariffId,
        name: 'Tuesday early rate',
        dayType: 'All',
        daysOfWeek: [2],
        startTime: '01:00',
        endTime: '03:00',
        timezone: 'UTC',
        priority: 7,
        effectiveFrom: now.toISOString(),
      });
    expect(overlappingRule.status).toBe(409);

    const estimate = await request(app)
      .post('/api/v1/pricing/calculate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tariffId,
        energyConsumedKwh: 1,
        durationMinutes: 0,
        promotionCodes: [promotionCode],
        chargingAt: now.toISOString(),
      });
    expect(estimate.status).toBe(200);
    expect(estimate.body.data.breakdown.discountAmount).toBe(1);
    expect(estimate.body.data.breakdown.taxAmount).toBe(1.8);
    expect(estimate.body.data.breakdown.totalAmount).toBe(10.8);

    const otherTenant = await request(app)
      .get(`/api/v1/tariffs/${tariffId}`)
      .set('Authorization', `Bearer ${apexToken}`);
    expect(otherTenant.status).toBe(404);

    const connector = await Connector.findOne({ organizationId: tariffResponse.body.data.organizationId });
    const assignmentResponse = await request(app)
      .post('/api/v1/tariff-assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tariffId,
        scopeType: 'Connector',
        targetId: connector._id.toString(),
        priority: 100,
        effectiveFrom: now.toISOString(),
        status: 'Active',
      });
    expect(assignmentResponse.status).toBe(201);
    const assignmentPreview = await request(app)
      .post('/api/v1/tariff-assignments/preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ connectorId: connector._id.toString(), atDate: now.toISOString() });
    expect(assignmentPreview.body.data.tariff._id).toBe(tariffId);

    const conflictingAssignment = await request(app)
      .post('/api/v1/tariff-assignments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tariffId,
        scopeType: 'Connector',
        targetId: connector._id.toString(),
        priority: 100,
        effectiveFrom: now.toISOString(),
        status: 'Active',
      });
    expect(conflictingAssignment.status).toBe(409);

    const history = await request(app)
      .get(`/api/v1/tariffs/${tariffId}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeGreaterThanOrEqual(3);
    expect(await Promotion.countDocuments({ code: promotionCode })).toBe(1);
    expect(await TaxConfiguration.exists({ _id: taxId })).toBeTruthy();
    expect(await TariffAssignment.exists({ tariffId })).toBeTruthy();
  });

  it('registers organizations with their first admin and rotates hashed refresh tokens', async () => {
    const invalidRegistration = await request(app).post('/api/v1/auth/register').send({
      name: 'Unsafe Registration',
      email: 'unsafe@example.com',
      password: 'Password@123',
    });
    expect(invalidRegistration.status).toBe(422);

    const registration = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Northstar Charge',
      name: 'Riley Admin',
      email: 'riley@northstar.example',
      password: 'Password@123',
    });
    expect(registration.status).toBe(201);
    expect(registration.body.data.user.role).toBe('Admin');
    expect(registration.body.data.refreshToken).toBeTruthy();

    const orgId = registration.body.data.user.organizationId;
    const organizationResponse = await request(app)
      .get('/api/v1/organizations/me')
      .set('Authorization', `Bearer ${registration.body.data.token}`);
    expect(organizationResponse.status).toBe(200);
    expect(organizationResponse.body.data.name).toBe('Northstar Charge');

    const updateOrganization = await request(app)
      .patch('/api/v1/organizations/me')
      .set('Authorization', `Bearer ${registration.body.data.token}`)
      .send({ address: '10 Charge Way', status: 'Suspended' });
    expect(updateOrganization.status).toBe(422);

    const updateProfile = await request(app)
      .patch('/api/v1/organizations/me')
      .set('Authorization', `Bearer ${registration.body.data.token}`)
      .send({ address: '10 Charge Way' });
    expect(updateProfile.status).toBe(200);
    expect(updateProfile.body.data.address).toBe('10 Charge Way');

    const storedToken = await RefreshToken.findOne({
      userId: registration.body.data.user.id,
    });
    expect(storedToken.tokenHash).not.toBe(registration.body.data.refreshToken);

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: registration.body.data.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.refreshToken).not.toBe(registration.body.data.refreshToken);

    const reusedToken = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: registration.body.data.refreshToken });
    expect(reusedToken.status).toBe(401);
    const family = await RefreshToken.find({ userId: registration.body.data.user.id });
    expect(family.every((token) => token.revokedAt)).toBe(true);

    const org = await Organization.findById(orgId);
    expect(org.address).toBe('10 Charge Way');
  });

  it('creates, updates, and suspends users within the authenticated tenant', async () => {
    const create = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Team Member',
        email: 'team.member@voltcharge.example',
        password: 'Password@123',
        role: 'Support Agent',
      });
    expect(create.status).toBe(201);

    const user = await User.findOne({ email: 'team.member@voltcharge.example' });
    const update = await request(app)
      .patch(`/api/v1/users/${user._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated Team Member' });
    expect(update.status).toBe(200);
    expect(update.body.data.name).toBe('Updated Team Member');

    const suspend = await request(app)
      .patch(`/api/v1/users/${user._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Suspended' });
    expect(suspend.status).toBe(200);

    const loginSuspended = await request(app).post('/api/v1/auth/login').send({
      email: 'team.member@voltcharge.example',
      password: 'Password@123',
    });
    expect(loginSuspended.status).toBe(403);

    const otherTenantUser = await User.findOne({ email: 'admin@apexev.ae' });
    const crossTenantUpdate = await request(app)
      .patch(`/api/v1/users/${otherTenantUser._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Attempted Cross Tenant Update' });
    expect(crossTenantUpdate.status).toBe(404);
  });

  it('logs out by revoking refresh and access tokens', async () => {
    const registration = await request(app).post('/api/v1/auth/register').send({
      organizationName: 'Logout Example',
      name: 'Log Out',
      email: 'logout@example.com',
      password: 'Password@123',
    });
    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: registration.body.data.refreshToken });
    expect(logout.status).toBe(200);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${registration.body.data.token}`);
    expect(me.status).toBe(401);
  });

  it('enforces authentication and returns dashboard KPIs', async () => {
    const unauth = await request(app).get('/api/v1/dashboard/overview');
    expect(unauth.status).toBe(401);

    const res = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.kpis.totalLocations).toBe(4);
    expect(res.body.data.kpis.totalChargers).toBe(6);
    expect(res.body.data.kpis.activeSessions).toBe(2);
    const kpis = res.body.data.kpis;
    expect(
      kpis.availablePorts + kpis.occupiedPorts + kpis.offlinePorts + kpis.faultedPorts + kpis.unclassifiedPorts
    ).toBe(kpis.totalConnectors);

    const acOnly = await request(app)
      .get('/api/v1/dashboard/overview?chargerType=AC')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(acOnly.status).toBe(200);
    expect(acOnly.body.data.kpis.totalChargers).toBe(
      await Charger.countDocuments({ organizationId: (await User.findOne({ email: 'admin@voltcharge.io' })).organizationId, chargerType: 'AC' })
    );

    const invalidRange = await request(app)
      .get('/api/v1/dashboard/overview?from=2026-02-31&to=2026-03-01')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(invalidRange.status).toBe(422);
  });

  it('enforces multi-tenant isolation between organizations', async () => {
    const voltRes = await request(app)
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${adminToken}`);
    const apexRes = await request(app)
      .get('/api/v1/locations')
      .set('Authorization', `Bearer ${apexToken}`);

    expect(voltRes.body.data.length).toBe(4);
    expect(apexRes.body.data.length).toBe(1);
    expect(apexRes.body.data[0].siteId).toBe('DXB-MAR-01');
  });

  it('validates infrastructure writes and enforces charger hierarchy', async () => {
    const location = await Location.findOne({ city: 'Bengaluru' });
    const charger = await Charger.findOne({ locationId: location._id });
    const otherLocation = await Location.findOne({
      organizationId: location.organizationId,
      _id: { $ne: location._id },
    });

    const invalidId = await request(app)
      .patch('/api/v1/locations/not-an-object-id')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Updated location' });
    expect(invalidId.status).toBe(422);

    const massAssignment = await request(app)
      .patch(`/api/v1/locations/${location._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Unsafe update', organizationId: otherLocation.organizationId });
    expect(massAssignment.status).toBe(422);

    const unsafeChargerUpdate = await request(app)
      .patch(`/api/v1/chargers/${charger._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Online' });
    expect(unsafeChargerUpdate.status).toBe(422);

    const invalidConnectorStatus = await request(app)
      .patch(`/api/v1/connectors/${(await Connector.findOne({ chargerId: charger._id }))._id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'Faulted' });
    expect(invalidConnectorStatus.status).toBe(422);

    const mismatchedEvseId = `TEST-${Date.now()}`;
    const mismatchedEvse = await request(app)
      .post('/api/v1/evses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        locationId: otherLocation._id.toString(),
        chargerId: charger._id.toString(),
        evseId: mismatchedEvseId,
        evseNumber: 1,
        maxPowerKw: 1,
      });
    expect(mismatchedEvse.status).toBe(404);
    expect(await EVSE.countDocuments({ evseId: mismatchedEvseId })).toBe(0);
  });

  it('keeps Site Manager location scoping restrictive, including empty assignments', async () => {
    const siteManager = await User.findOne({ email: 'site@voltcharge.io' });
    const assignedLocationIds = siteManager.assignedLocationIds;
    const outsideLocation = await Location.findOne({
      organizationId: siteManager.organizationId,
      _id: { $nin: assignedLocationIds },
    });
    expect(outsideLocation).toBeTruthy();

    const outOfScope = await request(app)
      .get(`/api/v1/locations/${outsideLocation._id}`)
      .set('Authorization', `Bearer ${siteManagerToken}`);
    expect(outOfScope.status).toBe(404);

    const filteredChargers = await request(app)
      .get(`/api/v1/chargers?locationId=${outsideLocation._id}`)
      .set('Authorization', `Bearer ${siteManagerToken}`);
    expect(filteredChargers.status).toBe(200);
    expect(filteredChargers.body.data).toHaveLength(0);

    try {
      siteManager.assignedLocationIds = [];
      await siteManager.save();
      const noLocations = await request(app)
        .get('/api/v1/locations')
        .set('Authorization', `Bearer ${siteManagerToken}`);
      expect(noLocations.status).toBe(200);
      expect(noLocations.body.data).toHaveLength(0);

      const emptyDashboard = await request(app)
        .get('/api/v1/dashboard/overview')
        .set('Authorization', `Bearer ${siteManagerToken}`);
      expect(emptyDashboard.status).toBe(200);
      expect(emptyDashboard.body.data.kpis.totalLocations).toBe(0);
      expect(emptyDashboard.body.data.kpis.totalChargers).toBe(0);
      expect(emptyDashboard.body.data.recentTransactions).toHaveLength(0);

      const emptyAnalytics = await request(app)
        .get('/api/v1/dashboard/analytics?days=14')
        .set('Authorization', `Bearer ${siteManagerToken}`);
      expect(emptyAnalytics.status).toBe(200);
      expect(emptyAnalytics.body.data.locationUtilization).toHaveLength(0);
      expect(emptyAnalytics.body.data.topDrivers).toHaveLength(0);
      expect(emptyAnalytics.body.data.summary.totalDrivers).toBe(0);
    } finally {
      siteManager.assignedLocationIds = assignedLocationIds;
      await siteManager.save();
    }
  });

  it('blocks charger deletion while an active charging session exists', async () => {
    const activeSession = await ChargingSession.findOne({
      status: { $in: ['Preparing', 'Active', 'Suspended'] },
    });
    expect(activeSession).toBeTruthy();

    const response = await request(app)
      .delete(`/api/v1/chargers/${activeSession.chargerId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(409);
  });

  it('enforces RBAC permissions on restricted endpoints', async () => {
    const res = await request(app)
      .post('/api/v1/tariffs')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        name: 'Illegal Tariff',
        code: 'ILL-01',
        energyPricePerKwh: 5,
      });

    expect(res.status).toBe(403);
  });

  it('limits notification read state changes to notifications visible to the user', async () => {
    const admin = await User.findOne({ email: 'admin@voltcharge.io' });
    const teammate = await User.findOne({ email: 'support@voltcharge.io' });
    const [privateNotification, sharedNotification] = await Notification.create([
      {
        organizationId: admin.organizationId,
        userId: teammate._id,
        title: 'Private notice',
        message: 'Only the teammate can read this.',
      },
      {
        organizationId: admin.organizationId,
        userId: null,
        title: 'Shared notice',
        message: 'Visible to everyone in the organization.',
      },
    ]);

    const inboxResponse = await request(app)
      .get('/api/v1/notifications?isRead=false&limit=1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(inboxResponse.status).toBe(200);
    expect(inboxResponse.body.data.some((item) => item._id === sharedNotification._id.toString())).toBe(true);
    expect(inboxResponse.body.meta.unreadCount).toBeGreaterThan(0);

    const forbiddenUpdate = await request(app)
      .patch(`/api/v1/notifications/${privateNotification._id}/read`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isRead: true });
    expect(forbiddenUpdate.status).toBe(404);
    expect((await Notification.findById(privateNotification._id)).isRead).toBe(false);

    const sharedUpdate = await request(app)
      .patch(`/api/v1/notifications/${sharedNotification._id}/read`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isRead: true });
    expect(sharedUpdate.status).toBe(200);
    expect((await Notification.findById(sharedNotification._id)).isRead).toBe(true);

    const invalidUpdate = await request(app)
      .patch(`/api/v1/notifications/${sharedNotification._id}/read`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isRead: 'yes' });
    expect(invalidUpdate.status).toBe(422);
  });

  it('keeps Charger, EVSE, and Connector distinct and rejects conflicting active sessions', async () => {
    const availableConnector = await Connector.findOne({ status: 'Available' });
    const driver = await Driver.findOne({ driverCode: 'DRV-1003' });
    expect(availableConnector).toBeTruthy();
    expect(driver).toBeTruthy();

    // Start session 1
    const start1 = await request(app)
      .post('/api/v1/sessions/start')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        connectorId: availableConnector._id.toString(),
        driverId: driver._id.toString(),
        paymentMethod: 'Wallet',
      });

    expect(start1.status).toBe(201);
    const sessionId = start1.body.data.session._id;
    const appliedTariffId = start1.body.data.session.tariffSnapshot.tariffId;
    const snapshotRate = start1.body.data.session.tariffSnapshot.energyPricePerKwh;

    // Attempt conflicting session 2 on same connector -> 409 Conflict
    const startConflict = await request(app)
      .post('/api/v1/sessions/start')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        connectorId: availableConnector._id.toString(),
        driverId: driver._id.toString(),
        paymentMethod: 'Wallet',
      });
    expect(startConflict.status).toBe(409);

    // Mutate tariff price mid-session; historical bill must still use snapshotRate!
    await Tariff.findByIdAndUpdate(appliedTariffId, { energyPricePerKwh: 999 });

    const stopRes = await request(app)
      .post(`/api/v1/sessions/${sessionId}/stop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        energyConsumedKwh: 10,
        paymentMethod: 'Wallet',
      });

    expect(stopRes.status).toBe(200);
    const stoppedSession = stopRes.body.data.session;
    expect(stoppedSession.tariffSnapshot.energyPricePerKwh).toBe(snapshotRate);
    expect(stoppedSession.costBreakdown.energyCost).toBeCloseTo(10 * snapshotRate, 2);
    expect(stopRes.body.data.billing.invoice.invoiceNumber).toBeTruthy();

    // Support Agent can refund the payment
    const paymentId = stopRes.body.data.billing.payment._id;
    const refundRes = await request(app)
      .post(`/api/v1/payments/${paymentId}/refund`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ reason: 'Test refund' });
    expect(refundRes.status).toBe(200);
    expect(refundRes.body.data.payment.status).toBe('Refunded');
  });

  it('prevents conflicting overlapping reservations on the same connector', async () => {
    const conn = await Connector.findOne({ status: 'Available' });
    const driver = await Driver.findOne({ driverCode: 'DRV-1002' });
    const startTime = new Date(Date.now() + 5 * 3600 * 1000).toISOString();
    const endTime = new Date(Date.now() + 6 * 3600 * 1000).toISOString();

    const first = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        connectorId: conn._id.toString(),
        driverId: driver._id.toString(),
        startTime,
        endTime,
      });
    expect(first.status).toBe(201);

    const overlap = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        connectorId: conn._id.toString(),
        driverId: driver._id.toString(),
        startTime,
        endTime,
      });
    expect(overlap.status).toBe(409);
  });
});
