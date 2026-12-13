import crypto from 'crypto';
import {
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EVSE,
  Fleet,
  MeterValue,
  Notification,
  Organization,
  RFIDCard,
  Vehicle,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { buildTariffSnapshot, calculateSessionCost, resolveApplicableTariff } from './tariffEngine.js';
import { processSessionBilling } from './billingService.js';
import { emitConnectorStatus, emitNotification, emitSessionUpdate } from './socketService.js';

const genId = (prefix: string) =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

export async function dispatchOcppCommandToGateway(charger: any, command: string, payload: Record<string, unknown>) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(`${env.ocppGatewayUrl}/internal/commands`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gateway-secret': env.gatewaySharedSecret,
      },
      body: JSON.stringify({
        chargerCode: charger.chargerId,
        ocppVersion: charger.ocppVersion,
        command,
        payload,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      return await resp.json();
    }
  } catch {
    // Gateway may not be running in isolated API test mode; return explicit offline-queued status
  }
  return {
    dispatched: false,
    transportMode: 'ocpp_gateway_offline_queued',
    chargerId: charger.chargerId,
    command,
    ocppVersion: charger.ocppVersion,
    isLiveHardwareConnected: false,
  };
}

export async function startChargingSession({
  organizationId,
  connectorId,
  driverId,
  vehicleId = null,
  rfidCardId = null,
  tariffId = null,
  meterStartKwh = 0,
  paymentMethod = 'Wallet',
  authMethod = 'App',
  isSimulated = false,
}: any) {
  const connector = await Connector.findOne({ _id: connectorId, organizationId });
  if (!connector) throw new ApiError(404, 'Connector not found');

  if (!['Available', 'Reserved', 'Preparing'].includes(connector.status)) {
    throw new ApiError(409, `Connector '${connector.portId}' is '${connector.status}'.`);
  }

  const existingActive = await ChargingSession.findOne({
    connectorId: connector._id,
    status: { $in: ['Preparing', 'Active', 'Suspended'] },
  });
  if (existingActive) {
    throw new ApiError(409, `Connector '${connector.portId}' already has active session ${existingActive.sessionId}.`);
  }

  const [charger, evse, driver, org] = await Promise.all([
    Charger.findOne({ _id: connector.chargerId, organizationId }),
    EVSE.findOne({ _id: connector.evseId, organizationId }),
    Driver.findOne({ _id: driverId, organizationId }),
    Organization.findById(organizationId),
  ]);

  if (!charger || !evse) throw new ApiError(404, 'Parent charger or EVSE not found');
  if (!driver) throw new ApiError(404, 'Driver not found');
  if (charger.status !== 'Online') {
    throw new ApiError(409, `Charger '${charger.chargerId}' is '${charger.status}'.`);
  }

  let fleetDiscountPercent = 0;
  if (driver.fleetId) {
    const fleet = await Fleet.findOne({ _id: driver.fleetId, organizationId });
    if (fleet) fleetDiscountPercent = fleet.discountPercent || 0;
  }

  const membershipDiscounts: Record<string, number> = { Standard: 0, Silver: 5, Gold: 10, Enterprise: 15 };
  const membershipDiscountPercent = membershipDiscounts[driver.membershipTier] || 0;

  if (vehicleId) {
    const vehicle = await Vehicle.findOne({ _id: vehicleId, organizationId });
    if (!vehicle) throw new ApiError(404, 'Vehicle not found');
  }

  if (rfidCardId) {
    const rfid = await RFIDCard.findOne({ _id: rfidCardId, organizationId });
    if (!rfid || rfid.status !== 'Active') throw new ApiError(400, 'RFID card invalid or inactive');
    rfid.lastUsedAt = new Date();
    await rfid.save();
  }

  const now = new Date();
  const tariff = await resolveApplicableTariff({
    organizationId,
    locationId: connector.locationId,
    chargerId: charger._id,
    connectorId: connector._id,
    tariffId,
    atDate: now,
  });

  const tariffSnapshot = await buildTariffSnapshot(tariff, {
    fleetDiscountPercent,
    membershipDiscountPercent,
    atDate: now,
  });

  const initialCost = calculateSessionCost(tariffSnapshot, { energyConsumedKwh: 0, durationMinutes: 0 });

  const session = await ChargingSession.create({
    organizationId,
    locationId: connector.locationId,
    chargerId: charger._id,
    evseId: evse._id,
    connectorId: connector._id,
    driverId: driver._id,
    vehicleId,
    fleetId: driver.fleetId || null,
    rfidCardId,
    tariffId: tariff._id,
    sessionId: genId('SES'),
    transactionId: genId('OCPP-TX'),
    startTime: now,
    meterStartKwh,
    energyConsumedKwh: 0,
    currentPowerKw: Math.min(connector.maxPowerKw, charger.maxPowerKw),
    stateOfChargePercent: 28,
    durationMinutes: 0,
    tariffSnapshot,
    costBreakdown: initialCost,
    paymentMethod,
    paymentStatus: 'Pending',
    status: 'Active',
    authMethod,
    isSimulated: Boolean(isSimulated || charger.isSimulated),
  });

  await MeterValue.create({
    organizationId,
    sessionId: session._id,
    chargerId: charger._id,
    connectorId: connector._id,
    timestamp: now,
    energyImportKwh: meterStartKwh,
    powerActiveKw: session.currentPowerKw,
    voltageV: charger.maxVoltage,
    socPercent: 28,
    isSimulated: session.isSimulated,
  });

  connector.status = 'Charging';
  connector.currentSessionId = session._id;
  connector.lastStatusUpdate = now;
  await connector.save();

  evse.status = 'Occupied';
  await evse.save();

  const ocppCommand = await dispatchOcppCommandToGateway(charger, 'RemoteStartTransaction', {
    connectorId: connector.connectorId,
    evseId: evse.evseNumber,
    sessionId: session.sessionId,
  });

  const populated = await ChargingSession.findById(session._id)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId chargerType maxPowerKw isSimulated')
    .populate('evseId', 'evseId evseNumber')
    .populate('connectorId', 'portId standard powerType maxPowerKw')
    .populate('driverId', 'name driverCode email')
    .populate('vehicleId', 'make model licensePlate');

  emitConnectorStatus(organizationId, connector);
  emitSessionUpdate(organizationId, populated, 'session:started');

  const notif = await Notification.create({
    organizationId,
    title: 'Charging Session Started',
    message: `Session ${session.sessionId} started on ${charger.name} (${connector.portId})`,
    type: 'Session',
    severity: 'info',
    link: '/sessions',
  });
  emitNotification(organizationId, notif);

  return { session: populated, ocppCommand, organization: org };
}

export async function recordSessionMeterValue({
  organizationId,
  sessionId,
  energyConsumedKwh,
  currentPowerKw,
  stateOfChargePercent,
  voltageV = 400,
  currentImportA = 100,
  idleMinutes = 0,
  isSimulated = false,
}: any) {
  const session = await ChargingSession.findOne({ _id: sessionId, organizationId });
  if (!session) throw new ApiError(404, 'Charging session not found');
  if (!['Active', 'Preparing', 'Suspended'].includes(session.status)) {
    throw new ApiError(400, `Cannot record meter value for session in status '${session.status}'`);
  }

  const now = new Date();
  const durationMinutes = Math.max(
    1,
    Math.round((now.getTime() - new Date(session.startTime).getTime()) / 60000)
  );

  session.energyConsumedKwh = Number(energyConsumedKwh ?? session.energyConsumedKwh);
  session.meterStopKwh = session.meterStartKwh + session.energyConsumedKwh;
  if (currentPowerKw !== undefined) session.currentPowerKw = currentPowerKw;
  if (stateOfChargePercent !== undefined) session.stateOfChargePercent = stateOfChargePercent;
  session.durationMinutes = durationMinutes;
  session.idleMinutes = idleMinutes;
  session.costBreakdown = calculateSessionCost(session.tariffSnapshot, {
    energyConsumedKwh: session.energyConsumedKwh,
    durationMinutes: session.durationMinutes,
    parkingMinutes: session.parkingMinutes || 0,
    idleMinutes: session.idleMinutes || 0,
  });
  await session.save();

  const meterSample = await MeterValue.create({
    organizationId,
    sessionId: session._id,
    chargerId: session.chargerId,
    connectorId: session.connectorId,
    timestamp: now,
    energyImportKwh: session.meterStopKwh,
    powerActiveKw: session.currentPowerKw,
    voltageV,
    currentImportA,
    socPercent: session.stateOfChargePercent,
    isSimulated: Boolean(isSimulated || session.isSimulated),
  });

  emitSessionUpdate(organizationId, session, 'session:update');
  return { session, meterSample };
}

export async function stopChargingSession({
  organizationId,
  sessionId,
  energyConsumedKwh = null,
  idleMinutes = 0,
  parkingMinutes = 0,
  stopReason = 'RemoteStop',
  paymentMethod = null,
}: any) {
  const session = await ChargingSession.findOne({ _id: sessionId, organizationId });
  if (!session) throw new ApiError(404, 'Charging session not found');
  if (!['Active', 'Preparing', 'Suspended'].includes(session.status)) {
    throw new ApiError(400, `Session is already '${session.status}'`);
  }

  const endTime = new Date();
  const elapsedMinutes = Math.max(
    1,
    Math.round((endTime.getTime() - new Date(session.startTime).getTime()) / 60000)
  );

  const finalEnergy =
    energyConsumedKwh !== null && energyConsumedKwh !== undefined
      ? Number(energyConsumedKwh)
      : session.energyConsumedKwh > 0
        ? session.energyConsumedKwh
        : Math.round((elapsedMinutes * 0.65 + 4.5) * 100) / 100;

  session.endTime = endTime;
  session.durationMinutes = elapsedMinutes;
  session.energyConsumedKwh = finalEnergy;
  session.meterStopKwh = Math.round((session.meterStartKwh + finalEnergy) * 100) / 100;
  session.currentPowerKw = 0;
  session.idleMinutes = idleMinutes;
  session.parkingMinutes = parkingMinutes;
  session.stopReason = stopReason;
  session.status = 'Completed';

  session.costBreakdown = calculateSessionCost(session.tariffSnapshot, {
    energyConsumedKwh: session.energyConsumedKwh,
    durationMinutes: session.durationMinutes,
    parkingMinutes: session.parkingMinutes,
    idleMinutes: session.idleMinutes,
  });

  const [connector, evse, charger, driver, org] = await Promise.all([
    Connector.findById(session.connectorId),
    EVSE.findById(session.evseId),
    Charger.findById(session.chargerId),
    Driver.findById(session.driverId),
    Organization.findById(organizationId),
  ]);

  const billing = await processSessionBilling({
    session,
    organization: org,
    paymentMethod: paymentMethod || session.paymentMethod || 'Wallet',
    idempotencyKey: `ses-stop-${session._id.toString()}`,
  });

  session.paymentStatus = billing.paymentStatus;
  await session.save();

  if (connector) {
    connector.status = 'Available';
    connector.currentSessionId = null;
    connector.lastStatusUpdate = endTime;
    await connector.save();
    emitConnectorStatus(organizationId, connector);
  }
  if (evse) {
    evse.status = 'Available';
    await evse.save();
  }
  if (charger) {
    charger.totalEnergyDeliveredKwh =
      Math.round(((charger.totalEnergyDeliveredKwh || 0) + finalEnergy) * 100) / 100;
    await charger.save();
  }
  if (driver) {
    driver.totalEnergyKwh = Math.round(((driver.totalEnergyKwh || 0) + finalEnergy) * 100) / 100;
    driver.totalSessions = (driver.totalSessions || 0) + 1;
    await driver.save();
  }

  const ocppCommand = charger
    ? await dispatchOcppCommandToGateway(charger, 'RemoteStopTransaction', {
        transactionId: session.transactionId,
        sessionId: session.sessionId,
      })
    : null;

  const populated = await ChargingSession.findById(session._id)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId chargerType maxPowerKw isSimulated')
    .populate('evseId', 'evseId evseNumber')
    .populate('connectorId', 'portId standard powerType maxPowerKw')
    .populate('driverId', 'name driverCode email')
    .populate('vehicleId', 'make model licensePlate');

  emitSessionUpdate(organizationId, populated, 'session:stopped');
  return { session: populated, billing, ocppCommand };
}
