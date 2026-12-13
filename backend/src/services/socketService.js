import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';

let ioInstance = null;

export function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) {
        return next(new Error('Unauthorized socket connection'));
      }
      const decoded = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(decoded.userId).lean();
      if (!user || user.status !== 'Active') {
        return next(new Error('Invalid user'));
      }
      socket.user = user;
      next();
    } catch {
      next(new Error('Invalid socket token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const orgRoom = `org:${socket.user.organizationId.toString()}`;
    const userRoom = `user:${socket.user._id.toString()}`;
    socket.join(orgRoom);
    socket.join(userRoom);

    socket.emit('connected', {
      message: 'Connected to VoltCharge real-time stream',
      organizationId: socket.user.organizationId,
      ocppMode: env.ocppSimulationMode ? 'sandbox_simulation' : 'ocpp_gateway',
    });

    socket.on('subscribe:charger', (chargerId) => {
      if (chargerId) socket.join(`charger:${chargerId}`);
    });

    socket.on('unsubscribe:charger', (chargerId) => {
      if (chargerId) socket.leave(`charger:${chargerId}`);
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function emitToOrg(organizationId, event, payload) {
  if (!ioInstance || !organizationId) return;
  ioInstance.to(`org:${organizationId.toString()}`).emit(event, {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}

export function emitChargerStatus(organizationId, charger) {
  emitToOrg(organizationId, 'charger:status', {
    chargerId: charger._id,
    code: charger.chargerId,
    status: charger.status,
    lastHeartbeat: charger.lastHeartbeat,
  });
}

export function emitConnectorStatus(organizationId, connector) {
  emitToOrg(organizationId, 'connector:status', {
    connectorId: connector._id,
    portId: connector.portId,
    chargerId: connector.chargerId,
    evseId: connector.evseId,
    status: connector.status,
    errorCode: connector.errorCode,
    faultDescription: connector.faultDescription,
    lastStatusUpdate: connector.lastStatusUpdate,
  });
}

export function emitSessionUpdate(organizationId, session, eventType = 'session:update') {
  emitToOrg(organizationId, eventType, { session });
}

export function emitNotification(organizationId, notification) {
  emitToOrg(organizationId, 'notification:new', { notification });
}

export function emitTransactionUpdate(organizationId, transaction) {
  emitToOrg(organizationId, 'transaction:update', { transaction });
}

export function emitEnergyTelemetry(organizationId, reading) {
  emitToOrg(organizationId, 'energy:telemetry', { reading });
}
