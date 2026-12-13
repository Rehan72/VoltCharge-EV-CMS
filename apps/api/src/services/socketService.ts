import { Server } from 'socket.io';
import type http from 'http';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';

let ioInstance: Server | null = null;

export function initSocket(httpServer: http.Server) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.corsOrigin.split(',').map((s) => s.trim()),
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
      if (!token) return next(new Error('Unauthorized socket connection'));
      const decoded = jwt.verify(token, env.jwtSecret) as { userId: string };
      const user = await User.findById(decoded.userId).lean();
      if (!user || user.status !== 'Active') return next(new Error('Invalid user'));
      (socket as any).user = user;
      next();
    } catch {
      next(new Error('Invalid socket token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const user = (socket as any).user;
    socket.join(`org:${user.organizationId.toString()}`);
    socket.join(`user:${user._id.toString()}`);
    socket.emit('connected', {
      message: 'Connected to VoltCharge real-time stream',
      organizationId: user.organizationId,
    });
  });

  return ioInstance;
}

export function emitToOrg(organizationId: any, event: string, payload: Record<string, unknown>) {
  if (!ioInstance || !organizationId) return;
  ioInstance.to(`org:${organizationId.toString()}`).emit(event, {
    ...payload,
    emittedAt: new Date().toISOString(),
  });
}

export const emitChargerStatus = (organizationId: any, charger: any) =>
  emitToOrg(organizationId, 'charger:status', {
    chargerId: charger._id,
    code: charger.chargerId,
    status: charger.status,
    isSimulated: charger.isSimulated,
    lastHeartbeat: charger.lastHeartbeat,
  });

export const emitConnectorStatus = (organizationId: any, connector: any) =>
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

export const emitSessionUpdate = (organizationId: any, session: any, eventType = 'session:update') =>
  emitToOrg(organizationId, eventType, { session });

export const emitNotification = (organizationId: any, notification: any) =>
  emitToOrg(organizationId, 'notification:new', { notification });

export const emitTransactionUpdate = (organizationId: any, transaction: any) =>
  emitToOrg(organizationId, 'transaction:update', { transaction });

export const emitOcppEvent = (organizationId: any, event: any) =>
  emitToOrg(organizationId, 'ocpp:event', { event });
