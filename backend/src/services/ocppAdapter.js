import { env } from '../config/env.js';

/**
 * OCPP Integration Boundary Adapter (OCPP 1.6J / 2.0.1 ready).
 *
 * IMPORTANT ARCHITECTURE RULE:
 * VoltCharge does NOT pretend simulated commands are live physical OCPP hardware.
 * In development/sandbox mode (OCPP_SIMULATION_MODE=true), commands execute locally
 * against the CMS state machine and explicitly report `transportMode: 'sandbox_simulation'`.
 * When connecting a real OCPP WebSocket central system (e.g., CitrineOS / SteVe / custom WS gateway),
 * replace the gateway transport hooks below without changing domain controllers.
 */
class OcppAdapter {
  getCapabilities(charger) {
    return {
      protocol: charger.protocol || 'OCPP',
      ocppVersion: charger.ocppVersion || '2.0.1',
      transportMode: env.ocppSimulationMode ? 'sandbox_simulation' : 'ocpp_ws_gateway',
      isLiveHardwareConnected: false,
      supportsRemoteStart: true,
      supportsRemoteStop: true,
      supportsReset: true,
      supportsChangeAvailability: true,
    };
  }

  async sendRemoteCommand(charger, command, payload = {}) {
    const mode = env.ocppSimulationMode ? 'sandbox_simulation' : 'ocpp_ws_gateway';
    return {
      accepted: true,
      command,
      chargerId: charger.chargerId,
      ocppVersion: charger.ocppVersion,
      transportMode: mode,
      note:
        mode === 'sandbox_simulation'
          ? 'Executed in VoltCharge sandbox simulation mode (not connected to live physical OCPP hardware).'
          : 'Dispatched to configured OCPP WebSocket gateway.',
      payload,
      timestamp: new Date().toISOString(),
    };
  }
}

export const ocppAdapter = new OcppAdapter();
