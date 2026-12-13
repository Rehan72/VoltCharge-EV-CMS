export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'VoltCharge Enterprise EV Charging Management Platform API',
    version: '2.0.0',
    description:
      'Multi-tenant EV CMS REST API for CPO Admin Web, Driver Mobile App, Billing, Fleet, and OCPP Gateway ingestion.',
  },
  servers: [{ url: '/api/v1', description: 'Primary API v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { summary: 'Health check', responses: { '200': { description: 'OK' } } } },
    '/auth/login': { post: { summary: 'Authenticate & issue access + refresh tokens', responses: { '200': { description: 'Authenticated' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token & issue new access token', responses: { '200': { description: 'Rotated' } } } },
    '/auth/logout': { post: { summary: 'Revoke refresh token', responses: { '200': { description: 'Revoked' } } } },
    '/dashboard/overview': { get: { summary: 'Multi-tenant KPI overview', responses: { '200': { description: 'KPIs' } } } },
    '/locations': {
      get: { summary: 'List tenant locations', responses: { '200': { description: 'List' } } },
      post: { summary: 'Create location', responses: { '201': { description: 'Created' } } },
    },
    '/chargers': {
      get: { summary: 'List chargers with EVSEs & Connectors', responses: { '200': { description: 'List' } } },
      post: { summary: 'Provision charger + EVSEs + Connectors', responses: { '201': { description: 'Created' } } },
    },
    '/chargers/{id}/remote': { post: { summary: 'Dispatch remote OCPP command', responses: { '200': { description: 'Dispatched' } } } },
    '/tariffs': {
      get: { summary: 'List tariffs & TOU rules', responses: { '200': { description: 'List' } } },
      post: { summary: 'Create tariff', responses: { '201': { description: 'Created' } } },
    },
    '/sessions/start': { post: { summary: 'Start session with frozen tariff snapshot', responses: { '201': { description: 'Started' } } } },
    '/sessions/{id}/stop': { post: { summary: 'Stop session, calculate bill & generate invoice', responses: { '200': { description: 'Stopped' } } } },
    '/sessions/{id}/meter-values': { get: { summary: 'Query time-series MeterValue samples', responses: { '200': { description: 'Samples' } } } },
    '/reservations': {
      get: { summary: 'List reservations', responses: { '200': { description: 'List' } } },
      post: { summary: 'Book port reservation', responses: { '201': { description: 'Booked' } } },
    },
    '/payments/{id}/refund': { post: { summary: 'Refund captured payment', responses: { '200': { description: 'Refunded' } } } },
    '/payments/webhook': { post: { summary: 'HMAC-verified payment gateway webhook', responses: { '200': { description: 'Processed' } } } },
    '/ocpp-events/ingest': { post: { summary: 'Ingest normalized OCPP 1.6J/2.0.1 events from gateway', responses: { '200': { description: 'Ingested' } } } },
  },
};
