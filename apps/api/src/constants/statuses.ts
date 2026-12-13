export const LOCATION_STATUSES = ['Active', 'Inactive', 'Maintenance', 'Archived'] as const;
export const ACCESS_TYPES = ['Public', 'Private', 'Restricted'] as const;

export const CHARGER_TYPES = ['AC', 'DC'] as const;
export const CHARGER_POWER_RATINGS = [3.3, 7.4, 11, 22, 30, 60, 120, 150, 240, 350] as const;
export const OCPP_VERSIONS = ['1.6J', '2.0.1'] as const;
export const CHARGER_STATUSES = ['Online', 'Offline', 'Faulted', 'Maintenance'] as const;
export const EVSE_STATUSES = ['Available', 'Occupied', 'Faulted', 'Unavailable', 'Maintenance'] as const;

export const CONNECTOR_STANDARDS = ['Type 2', 'CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'] as const;
export const CONNECTOR_STATUSES = [
  'Available',
  'Preparing',
  'Charging',
  'Suspended',
  'Finishing',
  'Reserved',
  'Faulted',
  'Unavailable',
] as const;

export const CURRENCIES = ['INR', 'AED', 'SAR', 'USD', 'EUR'] as const;
export const SESSION_STATUSES = ['Preparing', 'Active', 'Suspended', 'Completed', 'Faulted', 'Cancelled'] as const;
export const RESERVATION_STATUSES = ['Confirmed', 'Active', 'Completed', 'Cancelled', 'Expired'] as const;
export const PAYMENT_METHODS = ['Card', 'UPI', 'Wallet', 'RFID', 'FleetInvoice', 'NetBanking'] as const;
export const PAYMENT_STATUSES = ['Pending', 'Authorized', 'Captured', 'Failed', 'Refunded', 'PartiallyRefunded'] as const;
export const TRANSACTION_STATUSES = ['Pending', 'Completed', 'Failed', 'Refunded'] as const;
export const INVOICE_STATUSES = ['Draft', 'Issued', 'Paid', 'Overdue', 'Void', 'Refunded'] as const;
export const TICKET_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export const TICKET_STATUSES = ['Open', 'InProgress', 'Resolved', 'Closed'] as const;
export const WORK_ORDER_STATUSES = ['Scheduled', 'Dispatched', 'InProgress', 'Completed', 'Cancelled'] as const;
