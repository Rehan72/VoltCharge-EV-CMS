import { api } from '@/lib/api';

export const authService = {
  login: (payload: { email: string; password: string }) =>
    api.post('/auth/login', payload).then((r) => r.data.data),
  register: (payload: {
    organizationName: string;
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => api.post('/auth/register', payload).then((r) => r.data.data),
  logout: () => {
    const refreshToken = localStorage.getItem('voltcharge_refresh_token');
    return refreshToken ? api.post('/auth/logout', { refreshToken }) : Promise.resolve();
  },
  getMe: () => api.get('/auth/me').then((r) => r.data.data),
  updateProfile: (payload: Record<string, unknown>) =>
    api.patch('/auth/profile', payload).then((r) => r.data.data),
};

export const dashboardService = {
  getOverview: (params?: Record<string, unknown>) =>
    api.get('/dashboard/overview', { params }).then((r) => r.data.data),
  getAnalytics: (params: {
    period?: string;
    days?: number;
    from?: string;
    to?: string;
    timezone?: string;
    locationId?: string;
    chargerType?: string;
  }) =>
    api.get('/dashboard/analytics', { params }).then((r) => r.data.data),
};

export const globalSearchService = {
  search: (query: string) =>
    api.get('/search', { params: { q: query } }).then((r) => r.data.data),
};

export const infrastructureService = {
  listLocations: (params?: Record<string, unknown>) =>
    api.get('/locations', { params }).then((r) => r.data),
  listMapLocations: (params?: Record<string, unknown>) =>
    api.get('/locations/map-data', { params }).then((r) => r.data.data),
  getLocation: (id: string) => api.get(`/locations/${id}`).then((r) => r.data.data),
  createLocation: (payload: Record<string, unknown>) =>
    api.post('/locations', payload).then((r) => r.data.data),
  updateLocation: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/locations/${id}`, payload).then((r) => r.data.data),
  deleteLocation: (id: string) => api.delete(`/locations/${id}`).then((r) => r.data),

  listChargers: (params?: Record<string, unknown>) =>
    api.get('/chargers', { params }).then((r) => r.data),
  getCharger: (id: string) => api.get(`/chargers/${id}`).then((r) => r.data.data),
  createCharger: (payload: Record<string, unknown>) =>
    api.post('/chargers', payload).then((r) => r.data.data),
  updateCharger: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/chargers/${id}`, payload).then((r) => r.data.data),
  deleteCharger: (id: string) => api.delete(`/chargers/${id}`).then((r) => r.data),
  remoteAction: (id: string, payload: { action: string; status?: string }) =>
    api.post(`/chargers/${id}/remote`, payload).then((r) => r.data.data),

  listEvses: (params?: Record<string, unknown>) =>
    api.get('/evses', { params }).then((r) => r.data.data),
  createEvse: (payload: Record<string, unknown>) =>
    api.post('/evses', payload).then((r) => r.data.data),

  listConnectors: (params?: Record<string, unknown>) =>
    api.get('/connectors', { params }).then((r) => r.data.data),
  createConnector: (payload: Record<string, unknown>) =>
    api.post('/connectors', payload).then((r) => r.data.data),
  updateConnectorStatus: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/connectors/${id}/status`, payload).then((r) => r.data.data),
};

export const tariffService = {
  listTariffs: (params?: Record<string, unknown>) =>
    api.get('/tariffs', { params }).then((r) => r.data),
  getTariff: (id: string) => api.get(`/tariffs/${id}`).then((r) => r.data.data),
  getOverview: () => api.get('/tariffs/overview').then((r) => r.data.data),
  createTariff: (payload: Record<string, unknown>) =>
    api.post('/tariffs', payload).then((r) => r.data.data),
  updateTariff: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/tariffs/${id}`, payload).then((r) => r.data.data),
  deleteTariff: (id: string) => api.delete(`/tariffs/${id}`).then((r) => r.data),
  activateTariff: (id: string) => api.post(`/tariffs/${id}/activate`).then((r) => r.data.data),
  deactivateTariff: (id: string) => api.post(`/tariffs/${id}/deactivate`).then((r) => r.data.data),
  duplicateTariff: (id: string) => api.post(`/tariffs/${id}/duplicate`).then((r) => r.data.data),
  getHistory: (id: string) => api.get(`/tariffs/${id}/history`).then((r) => r.data),
  createRule: (payload: Record<string, unknown>) =>
    api.post('/tariffs/rules', payload).then((r) => r.data.data),
  updateRule: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/tariffs/rules/${id}`, payload).then((r) => r.data.data),
  deleteRule: (ruleId: string) => api.delete(`/tariffs/rules/${ruleId}`).then((r) => r.data),
  previewCost: (payload: Record<string, unknown>) =>
    api.post('/tariffs/preview', payload).then((r) => r.data.data),
};

export const pricingService = {
  calculate: (payload: Record<string, unknown>) =>
    api.post('/pricing/calculate', payload).then((r) => r.data.data),
  listAssignments: (params?: Record<string, unknown>) =>
    api.get('/tariff-assignments', { params }).then((r) => r.data.data),
  createAssignment: (payload: Record<string, unknown>) =>
    api.post('/tariff-assignments', payload).then((r) => r.data.data),
  updateAssignment: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/tariff-assignments/${id}`, payload).then((r) => r.data.data),
  deleteAssignment: (id: string) => api.delete(`/tariff-assignments/${id}`).then((r) => r.data),
  previewAssignment: (connectorId: string, atDate?: string) =>
    api.post('/tariff-assignments/preview', { connectorId, atDate }).then((r) => r.data.data),
  listPromotions: (params?: Record<string, unknown>) =>
    api.get('/promotions', { params }).then((r) => r.data.data),
  createPromotion: (payload: Record<string, unknown>) =>
    api.post('/promotions', payload).then((r) => r.data.data),
  updatePromotion: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/promotions/${id}`, payload).then((r) => r.data.data),
  deletePromotion: (id: string) => api.delete(`/promotions/${id}`),
  listTaxConfigurations: (params?: Record<string, unknown>) =>
    api.get('/tax-configurations', { params }).then((r) => r.data.data),
  createTaxConfiguration: (payload: Record<string, unknown>) =>
    api.post('/tax-configurations', payload).then((r) => r.data.data),
  updateTaxConfiguration: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/tax-configurations/${id}`, payload).then((r) => r.data.data),
  deleteTaxConfiguration: (id: string) => api.delete(`/tax-configurations/${id}`),
};

export const sessionService = {
  listSessions: (params?: Record<string, unknown>) =>
    api.get('/sessions', { params }).then((r) => r.data),
  getSession: (id: string) => api.get(`/sessions/${id}`).then((r) => r.data.data),
  startSession: (payload: Record<string, unknown>) =>
    api.post('/sessions/start', payload).then((r) => r.data.data),
  updateTelemetry: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/sessions/${id}/telemetry`, payload).then((r) => r.data.data),
  stopSession: (id: string, payload: Record<string, unknown>) =>
    api.post(`/sessions/${id}/stop`, payload).then((r) => r.data.data),

  listReservations: (params?: Record<string, unknown>) =>
    api.get('/reservations', { params }).then((r) => r.data),
  bookReservation: (payload: Record<string, unknown>) =>
    api.post('/reservations', payload).then((r) => r.data.data),
  cancelReservation: (id: string, reason?: string) =>
    api.post(`/reservations/${id}/cancel`, { reason }).then((r) => r.data.data),
};

export const fleetService = {
  listDrivers: (params?: Record<string, unknown>) =>
    api.get('/drivers', { params }).then((r) => r.data),
  createDriver: (payload: Record<string, unknown>) =>
    api.post('/drivers', payload).then((r) => r.data.data),
  updateDriver: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/drivers/${id}`, payload).then((r) => r.data.data),
  deleteDriver: (id: string) => api.delete(`/drivers/${id}`).then((r) => r.data),

  listFleets: (params?: Record<string, unknown>) =>
    api.get('/fleets', { params }).then((r) => r.data),
  createFleet: (payload: Record<string, unknown>) =>
    api.post('/fleets', payload).then((r) => r.data.data),
  updateFleet: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/fleets/${id}`, payload).then((r) => r.data.data),

  listVehicles: (params?: Record<string, unknown>) =>
    api.get('/vehicles', { params }).then((r) => r.data.data),
  createVehicle: (payload: Record<string, unknown>) =>
    api.post('/vehicles', payload).then((r) => r.data.data),

  listRfidCards: (params?: Record<string, unknown>) =>
    api.get('/rfid-cards', { params }).then((r) => r.data.data),
  createRfidCard: (payload: Record<string, unknown>) =>
    api.post('/rfid-cards', payload).then((r) => r.data.data),
  updateRfidCard: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/rfid-cards/${id}`, payload).then((r) => r.data.data),
};

export const billingService = {
  listTransactions: (params?: Record<string, unknown>) =>
    api.get('/transactions', { params }).then((r) => r.data),
  listPayments: (params?: Record<string, unknown>) =>
    api.get('/payments', { params }).then((r) => r.data),
  refundPayment: (id: string, payload: { amount?: number; reason?: string }) =>
    api.post(`/payments/${id}/refund`, payload).then((r) => r.data.data),
  listInvoices: (params?: Record<string, unknown>) =>
    api.get('/invoices', { params }).then((r) => r.data),
  getInvoice: (id: string) => api.get(`/invoices/${id}`).then((r) => r.data.data),
  listWallets: () => api.get('/wallets').then((r) => r.data.data),
  createWalletTopUpOrder: (id: string, payload: { amount: number }) =>
    api.post(`/wallets/${id}/top-up/orders`, payload).then((r) => r.data.data),
  verifyWalletTopUp: (
    id: string,
    payload: {
      paymentId: string;
      orderId: string;
      razorpayPaymentId: string;
      signature: string;
    }
  ) => api.post(`/wallets/${id}/top-up/verify`, payload).then((r) => r.data.data),
  getWalletTopUpStatus: (walletId: string, paymentId: string) =>
    api.get(`/wallets/${walletId}/top-up/${paymentId}`).then((r) => r.data.data),
};

export const operationsService = {
  listTickets: (params?: Record<string, unknown>) =>
    api.get('/maintenance/tickets', { params }).then((r) => r.data),
  createTicket: (payload: Record<string, unknown>) =>
    api.post('/maintenance/tickets', payload).then((r) => r.data.data),
  updateTicket: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/maintenance/tickets/${id}`, payload).then((r) => r.data.data),
  listWorkOrders: () => api.get('/maintenance/work-orders').then((r) => r.data.data),
  createWorkOrder: (payload: Record<string, unknown>) =>
    api.post('/maintenance/work-orders', payload).then((r) => r.data.data),
  updateWorkOrder: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/maintenance/work-orders/${id}`, payload).then((r) => r.data.data),
  getEnergyOverview: (params?: Record<string, unknown>) =>
    api.get('/energy', { params }).then((r) => r.data.data),

  listNotifications: (params?: Record<string, unknown>) =>
    api.get('/notifications', { params }).then((r) => r.data),
  markNotificationRead: (id: string, isRead = true) =>
    api.patch(`/notifications/${id}/read`, { isRead }).then((r) => r.data),
  listAuditLogs: (params?: Record<string, unknown>) =>
    api.get('/audit-logs', { params }).then((r) => r.data),

  listUsers: () => api.get('/users').then((r) => r.data.data),
  createUser: (payload: Record<string, unknown>) =>
    api.post('/users', payload).then((r) => r.data.data),
  updateUser: (id: string, payload: Record<string, unknown>) =>
    api.patch(`/users/${id}`, payload).then((r) => r.data.data),
  updateUserStatus: (id: string, status: 'Active' | 'Suspended') =>
    api.patch(`/users/${id}/status`, { status }).then((r) => r.data.data),
  listRoles: () => api.get('/roles').then((r) => r.data.data),
  getOrgSettings: () => api.get('/organizations/me').then((r) => r.data.data),
  updateOrgSettings: (payload: Record<string, unknown>) =>
    api.patch('/organizations/me', payload).then((r) => r.data.data),
  listOrganizations: () => api.get('/organizations').then((r) => r.data.data),
};
