import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getGatewayStatus } from './status.js';

const port = Number(process.env.OCPP_PORT ?? 9220);
const apiUrl = process.env.API_INTERNAL_URL ?? 'http://localhost:5000/api/v1';

const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(getGatewayStatus(apiUrl)));
});

const wss = new WebSocketServer({ server, path: '/ocpp' });

wss.on('connection', (socket: WebSocket, request) => {
  const chargePointId = request.url?.split('/').filter(Boolean).pop() ?? 'unknown';
  console.log(`[OCPP] Sandbox connection: ${chargePointId}`);

  socket.on('message', (data) => {
    console.log(`[OCPP] ${chargePointId}: ${data.toString()}`);
  });

  socket.on('close', () => {
    console.log(`[OCPP] Sandbox disconnected: ${chargePointId}`);
  });
});

server.listen(port, () => {
  console.log(`[OCPP] Sandbox gateway listening on port ${port}`);
});
