export function getGatewayStatus(apiUrl = 'http://localhost:5000/api/v1') {
  return {
    service: 'VoltCharge OCPP Gateway',
    mode: 'sandbox_simulation',
    apiUrl,
  };
}
