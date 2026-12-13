import { Router } from 'express';
import {
  Charger,
  ChargerConnection,
  ChargerEvent,
  ChargingSession,
  Connector,
  MeterValue,
} from '../../models/index.js';
import { ApiResponse } from '../../utils/ApiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { verifyGatewaySecret } from '../../middleware/index.js';
import { emitChargerStatus, emitConnectorStatus, emitOcppEvent } from '../../services/socketService.js';

export const ocppIngestionRouter = Router();
ocppIngestionRouter.use(verifyGatewaySecret);

ocppIngestionRouter.post(
  '/ingest',
  asyncHandler(async (req, res) => {
    const {
      chargerCode,
      ocppVersion = '2.0.1',
      eventType,
      isSimulated = true,
      origin = 'SIMULATOR',
      payload = {},
      correlationId,
    } = req.body;

    const charger = await Charger.findOne({ chargerId: String(chargerCode).toUpperCase(), deletedAt: null });
    if (!charger) {
      return ApiResponse.success(res, { accepted: false, reason: 'Unknown chargerId' }, 'Ignored unknown charger');
    }

    const now = new Date();
    charger.isSimulated = Boolean(isSimulated);
    if (['BootNotification', 'Heartbeat', 'StatusNotification', 'MeterValues'].includes(eventType)) {
      charger.lastHeartbeat = now;
      if (charger.status === 'Offline') charger.status = 'Online';
    }
    if (eventType === 'ConnectionChanged' && payload.connectionState === 'Disconnected') {
      charger.status = 'Offline';
    }
    await charger.save();

    if (eventType === 'ConnectionChanged') {
      await ChargerConnection.findOneAndUpdate(
        { chargerId: charger._id },
        {
          organizationId: charger.organizationId,
          chargerId: charger._id,
          chargerCode: charger.chargerId,
          ocppVersion,
          connectionState: payload.connectionState || 'Connected',
          origin,
          isSimulated: Boolean(isSimulated),
          ...(payload.connectionState === 'Disconnected' ? { disconnectedAt: now } : { connectedAt: now, disconnectedAt: null }),
          lastHeartbeatAt: now,
        },
        { upsert: true }
      );
    }

    if (eventType === 'StatusNotification' && payload.connectorId !== undefined) {
      const conn = await Connector.findOne({
        chargerId: charger._id,
        connectorId: Number(payload.connectorId),
      });
      if (conn) {
        conn.status = payload.status || conn.status;
        conn.errorCode = payload.errorCode || null;
        conn.faultDescription = payload.faultDescription || null;
        conn.lastStatusUpdate = now;
        await conn.save();
        emitConnectorStatus(charger.organizationId, conn);
      }
    }

    if (eventType === 'MeterValues' && payload.sessionId) {
      const ses = await ChargingSession.findOne({ sessionId: payload.sessionId });
      if (ses) {
        await MeterValue.create({
          organizationId: charger.organizationId,
          sessionId: ses._id,
          chargerId: charger._id,
          connectorId: ses.connectorId,
          timestamp: now,
          energyImportKwh: Number(payload.energyImportKwh || 0),
          powerActiveKw: Number(payload.powerActiveKw || 0),
          voltageV: Number(payload.voltageV || 400),
          currentImportA: Number(payload.currentImportA || 0),
          socPercent: payload.socPercent,
          isSimulated: Boolean(isSimulated),
        });
      }
    }

    const evt = await ChargerEvent.create({
      organizationId: charger.organizationId,
      chargerId: charger._id,
      chargerCode: charger.chargerId,
      ocppVersion,
      eventType,
      direction: 'Inbound',
      correlationId,
      isSimulated: Boolean(isSimulated),
      origin,
      payload,
    });

    emitChargerStatus(charger.organizationId, charger);
    emitOcppEvent(charger.organizationId, evt);

    return ApiResponse.success(res, { accepted: true, eventId: evt._id }, 'OCPP event ingested');
  })
);
