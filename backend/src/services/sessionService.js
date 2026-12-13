import crypto from 'crypto';
import {
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EVSE,
  Fleet,
  Notification,
  Organization,
  RFIDCard,
  Vehicle,
} from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { buildTariffSnapshot, calculateSessionCost, resolveApplicableTariff } from './tariffEngine.js';
import { processSessionBilling } from './billingService.js';
import { consumePromotionReservations, reservePromotionUsage } from './promotion.service.js';
import { ocppAdapter } from './ocppAdapter.js';
import {
  emitConnectorStatus,
  emitNotification,
  emitSessionUpdate,
} from './socketService.js';

function genId(prefix) {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

export async function startChargingSession({
  organizationId,
  connectorId,
  driverId,
  vehicleId = null,
  rfidCardId = null,
  promotionCodes = [],
  meterStartKwh = 0,
  paymentMethod = 'Wallet',
  authMethod = 'App',
}) {
  const connector = await Connector.findOne({ _id: connectorId, organizationId });
  if (!connector) throw new ApiError(404, 'Connector not found');

  if (!['Available', 'Reserved', 'Preparing'].includes(connector.status)) {
    throw new ApiError(
      409,
      `Connector '${connector.portId}' is currently '${connector.status}' and cannot start a new session.`
    );
  }

  // Explicitly check for conflicting active/preparing/suspended sessions
  const existingActive = await ChargingSession.findOne({
    connectorId: connector._id,
    status: { $in: ['Preparing', 'Active', 'Suspended'] },
  });
  if (existingActive) {
    throw new ApiError(
      409,
      `Connector '${connector.portId}' already has active session ${existingActive.sessionId}.`
    );
  }

  const [charger, evse, driver, org] = await Promise.all([
    Charger.findOne({ _id: connector.chargerId, organizationId }),
    EVSE.findOne({ _id: connector.evseId, organizationId }),
    Driver.findOne({ _id: driverId, organizationId }),
    Organization.findById(organizationId),
  ]);

  if (!charger) throw new ApiError(404, 'Parent charger not found');
  if (!evse) throw new ApiError(404, 'Parent EVSE not found');
  if (!driver) throw new ApiError(404, 'Driver not found');
  if (charger.status !== 'Online') {
    throw new ApiError(409, `Charger '${charger.chargerId}' is '${charger.status}' and unavailable.`);
  }

  let fleetDiscountPercent = 0;
  if (driver.fleetId) {
    const fleet = await Fleet.findOne({ _id: driver.fleetId, organizationId });
    if (fleet) fleetDiscountPercent = fleet.discountPercent || 0;
  }

  const membershipDiscounts = { Standard: 0, Silver: 5, Gold: 10, Enterprise: 15 };
  const membershipDiscountPercent = membershipDiscounts[driver.membershipTier] || 0;

  if (vehicleId) {
    const vehicle = await Vehicle.findOne({ _id: vehicleId, organizationId });
    if (!vehicle) throw new ApiError(404, 'Vehicle not found');
  }

  if (rfidCardId) {
    const rfid = await RFIDCard.findOne({ _id: rfidCardId, organizationId });
    if (!rfid || rfid.status !== 'Active') {
      throw new ApiError(400, 'RFID card is invalid or not active');
    }
    rfid.lastUsedAt = new Date();
    await rfid.save();
  }

  const now = new Date();
  const tariff = await resolveApplicableTariff({
    organizationId,
    locationId: connector.locationId,
    chargerId: charger._id,
    connectorId: connector._id,
    atDate: now,
  });

  const tariffSnapshot = await buildTariffSnapshot(tariff, {
    fleetDiscountPercent,
    membershipDiscountPercent,
    atDate: now,
    promotionCodes,
    locationId: connector.locationId,
    fleetId: driver.fleetId || null,
    membershipTier: driver.membershipTier,
  });

  const initialCost = calculateSessionCost(tariffSnapshot, {
    energyConsumedKwh: 0,
    durationMinutes: 0,
  });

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
  });

  try {
    await reservePromotionUsage({
      organizationId,
      sessionId: session._id,
      promotions: tariffSnapshot.promotions,
      atDate: now,
    });
  } catch (error) {
    await ChargingSession.deleteOne({ _id: session._id, organizationId });
    throw error;
  }

  connector.status = 'Charging';
  connector.currentSessionId = session._id;
  connector.lastStatusUpdate = now;
  await connector.save();

  evse.status = 'Occupied';
  await evse.save();

  const ocppCommand = await ocppAdapter.sendRemoteCommand(charger, 'RemoteStartTransaction', {
    connectorId: connector.connectorId,
    evseId: evse.evseNumber,
    sessionId: session.sessionId,
  });

  const populated = await ChargingSession.findById(session._id)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId chargerType maxPowerKw')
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

export async function updateSessionTelemetry({
  organizationId,
  sessionId,
  energyConsumedKwh,
  currentPowerKw,
  stateOfChargePercent,
  idleMinutes = 0,
}) {
  const session = await ChargingSession.findOne({ _id: sessionId, organizationId });
  if (!session) throw new ApiError(404, 'Charging session not found');
  if (!['Active', 'Preparing', 'Suspended'].includes(session.status)) {
    throw new ApiError(400, `Cannot update telemetry for session in status '${session.status}'`);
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

  await consumePromotionReservations({ organizationId, sessionId: session._id });

  await session.save();

  const populated = await ChargingSession.findById(session._id)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId chargerType maxPowerKw')
    .populate('evseId', 'evseId evseNumber')
    .populate('connectorId', 'portId standard powerType maxPowerKw')
    .populate('driverId', 'name driverCode email')
    .populate('vehicleId', 'make model licensePlate');

  emitSessionUpdate(organizationId, populated, 'session:update');
  return populated;
}

export async function stopChargingSession({
  organizationId,
  sessionId,
  energyConsumedKwh = null,
  idleMinutes = 0,
  parkingMinutes = 0,
  stopReason = 'RemoteStop',
  paymentMethod = null,
}) {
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
    ? await ocppAdapter.sendRemoteCommand(charger, 'RemoteStopTransaction', {
        transactionId: session.transactionId,
        sessionId: session.sessionId,
      })
    : null;

  const populated = await ChargingSession.findById(session._id)
    .populate('locationId', 'name siteId city')
    .populate('chargerId', 'name chargerId chargerType maxPowerKw')
    .populate('evseId', 'evseId evseNumber')
    .populate('connectorId', 'portId standard powerType maxPowerKw')
    .populate('driverId', 'name driverCode email')
    .populate('vehicleId', 'make model licensePlate');

  emitSessionUpdate(organizationId, populated, 'session:stopped');

  return {
    session: populated,
    billing,
    ocppCommand,
  };
}
