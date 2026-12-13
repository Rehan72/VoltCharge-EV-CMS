export const LOCATION_STATUSES = ['Active', 'Inactive', 'Maintenance'];
export const ACCESS_TYPES = ['Public', 'Private', 'Restricted'];

export const CHARGER_TYPES = ['AC', 'DC'];
export const CHARGER_POWER_RATINGS = [3.3, 7.4, 11, 22, 30, 60, 120, 150, 240, 350];
export const OCPP_VERSIONS = ['1.6J', '2.0.1'];
export const CHARGER_STATUSES = ['Online', 'Offline', 'Faulted', 'Maintenance'];
export const EVSE_STATUSES = ['Available', 'Occupied', 'Faulted', 'Unavailable', 'Maintenance'];

export const CONNECTOR_STANDARDS = ['Type 2', 'CCS2', 'CHAdeMO', 'GB/T', 'CCS1', 'NACS'];
export const CONNECTOR_STATUSES = [
  'Available',
  'Preparing',
  'Charging',
  'Suspended',
  'Finishing',
  'Reserved',
  'Faulted',
  'Unavailable',
];

export const CURRENCIES = ['INR', 'AED', 'SAR', 'USD', 'EUR'];

export const SESSION_STATUSES = ['Preparing', 'Active', 'Suspended', 'Completed', 'Faulted', 'Cancelled'];
export const RESERVATION_STATUSES = ['Confirmed', 'Active', 'Completed', 'Cancelled', 'Expired'];
export const PAYMENT_METHODS = ['Card', 'UPI', 'Wallet', 'RFID', 'FleetInvoice', 'NetBanking', 'Other'];
export const PAYMENT_STATUSES = ['Pending', 'Authorized', 'Captured', 'Failed', 'Refunded', 'PartiallyRefunded'];
export const TRANSACTION_STATUSES = ['Pending', 'Completed', 'Failed', 'Refunded'];
export const INVOICE_STATUSES = ['Draft', 'Issued', 'Paid', 'Overdue', 'Void', 'Refunded'];

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const TICKET_STATUSES = ['Open', 'InProgress', 'Resolved', 'Closed'];
export const WORK_ORDER_STATUSES = ['Scheduled', 'Dispatched', 'InProgress', 'Completed', 'Cancelled'];
