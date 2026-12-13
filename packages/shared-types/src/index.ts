export type UserRole =
  | 'Platform Super Admin'
  | 'Organization Admin'
  | 'CPO Admin'
  | 'Operations Manager'
  | 'Site Manager'
  | 'Fleet Manager'
  | 'Support Agent'
  | 'Finance Manager'
  | 'Technician'
  | 'Driver';

export type CurrencyCode = 'INR' | 'AED' | 'SAR' | 'USD' | 'EUR';
export type OcppVersion = '1.6J' | '2.0.1';
export type ChargerType = 'AC' | 'DC';
export type ConnectorStandard = 'Type 2' | 'CCS2' | 'CCS1' | 'CHAdeMO' | 'GB/T' | 'NACS';
export type ConnectorStatus =
  | 'Available'
  | 'Preparing'
  | 'Charging'
  | 'Suspended'
  | 'Finishing'
  | 'Reserved'
  | 'Faulted'
  | 'Unavailable';

export type ChargerStatus = 'Online' | 'Offline' | 'Faulted' | 'Maintenance';
export type SessionStatus = 'Preparing' | 'Active' | 'Suspended' | 'Completed' | 'Faulted' | 'Cancelled';

export interface TariffSnapshotDTO {
  tariffId: string;
  name: string;
  code: string;
  version: number;
  currency: CurrencyCode;
  energyPricePerKwh: number;
  timePricePerMinute: number;
  sessionStartFee: number;
  fixedChargingFee: number;
  parkingFeePerMinute: number;
  idleFeePerMinute: number;
  idleGracePeriodMinutes: number;
  taxRatePercent: number;
  serviceChargePercent: number;
  appliedDiscountPercent: number;
  appliedRuleName: string;
  capturedAt: string;
}

export interface CostBreakdownDTO {
  energyCost: number;
  timeCost: number;
  sessionStartFee: number;
  fixedChargingFee: number;
  parkingFee: number;
  idleFee: number;
  subtotal: number;
  discountAmount: number;
  serviceCharge: number;
  taxAmount: number;
  totalAmount: number;
  currency: CurrencyCode;
}

export interface OcppNormalizedEvent {
  eventId: string;
  chargerId: string;
  ocppVersion: OcppVersion;
  eventType:
    | 'BootNotification'
    | 'Heartbeat'
    | 'StatusNotification'
    | 'Authorize'
    | 'StartTransaction'
    | 'StopTransaction'
    | 'MeterValues'
    | 'FirmwareStatusNotification'
    | 'DiagnosticsStatusNotification'
    | 'ConnectionChanged';
  isSimulated: boolean;
  origin: 'SIMULATOR' | 'HARDWARE_GATEWAY';
  timestamp: string;
  payload: Record<string, unknown>;
}
