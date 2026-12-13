export type UserRole =
  | 'Super Admin'
  | 'Admin'
  | 'CPO'
  | 'Fleet Manager'
  | 'Site Manager'
  | 'Support Agent'
  | 'Driver';

export type CurrencyCode = 'INR' | 'AED' | 'SAR' | 'USD' | 'EUR';

export interface OrganizationInfo {
  id: string;
  _id?: string;
  name: string;
  code: string;
  defaultCurrency: CurrencyCode;
  defaultTimezone: string;
  address?: string;
  contactEmail?: string;
  contactPhone?: string;
  taxId?: string;
  billingConfig?: {
    gstRatePercent: number;
    serviceChargePercent: number;
    invoicePrefix: string;
    paymentGateway: string;
    autoInvoice: boolean;
  };
  ocppConfig?: {
    endpointUrl: string;
    heartbeatIntervalSec: number;
    meterValueIntervalSec: number;
    simulationEnabled: boolean;
  };
}

export interface AuthUser {
  id: string;
  organizationId: string;
  organization?: OrganizationInfo;
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  phone?: string;
  timezone: string;
  assignedLocationIds: string[];
  fleetId?: string | null;
  driverId?: string | null;
  notificationPreferences?: {
    emailAlerts: boolean;
    faultAlerts: boolean;
    sessionUpdates: boolean;
    billingAlerts: boolean;
  };
  status: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface LocationItem {
  _id: string;
  siteId: string;
  name: string;
  country: string;
  state: string;
  city: string;
  postalCode: string;
  address: string;
  latitude: number;
  longitude: number;
  contactPerson?: string;
  contactPhone?: string;
  operatingHours?: {
    is24x7: boolean;
    openTime: string;
    closeTime: string;
  };
  parkingCapacity: number;
  amenities: string[];
  accessType: 'Public' | 'Private' | 'Restricted';
  status: 'Active' | 'Inactive' | 'Maintenance';
  gridCapacityKw: number;
  solarCapacityKw: number;
  operatorName?: string;
  stats?: {
    totalChargers: number;
    onlineChargers: number;
    totalPorts: number;
    availablePorts: number;
    occupiedPorts: number;
    offlinePorts: number;
    faultedPorts: number;
    unclassifiedPorts?: number;
    maxPowerKw: number;
    connectorStandards: string[];
    offlineChargers?: number;
    faultedChargers?: number;
    latestHeartbeatAt?: string | null;
  };
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  type: 'Session' | 'ChargerFault' | 'Billing' | 'Maintenance' | 'Reservation' | 'System';
  severity: 'info' | 'warning' | 'error' | 'success';
  isRead: boolean;
  link?: string;
  createdAt: string;
}

export interface GlobalSearchResult {
  id: string;
  title: string;
  subtitle: string;
  status?: string;
  type: string;
  href: string;
}

export interface GlobalSearchResponse {
  query: string;
  results: Record<string, GlobalSearchResult[]>;
}

export interface ConnectorItem {
  _id: string;
  portId: string;
  connectorId: number;
  standard: 'Type 2' | 'CCS2' | 'CHAdeMO' | 'GB/T' | 'CCS1' | 'NACS';
  powerType: 'AC' | 'DC';
  maxPowerKw: number;
  maxVoltage: number;
  maxCurrent: number;
  status:
    | 'Available'
    | 'Preparing'
    | 'Charging'
    | 'Suspended'
    | 'Finishing'
    | 'Reserved'
    | 'Faulted'
    | 'Unavailable';
  errorCode?: string | null;
  faultDescription?: string | null;
  lastStatusUpdate: string;
  locationId?: any;
  chargerId?: any;
  evseId?: any;
}

export interface EvseItem {
  _id: string;
  evseId: string;
  evseNumber: number;
  maxPowerKw: number;
  meterSerial?: string;
  status: string;
}

export interface ChargerItem {
  _id: string;
  chargerId: string;
  name: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  chargerType: 'AC' | 'DC';
  maxPowerKw: number;
  maxVoltage: number;
  maxCurrent: number;
  portCount: number;
  protocol: string;
  ocppVersion: '1.6J' | '2.0.1';
  firmwareVersion: string;
  networkConnectivity: string;
  installationDate: string;
  warrantyDate?: string;
  lastHeartbeat: string;
  status: 'Online' | 'Offline' | 'Faulted' | 'Maintenance';
  loadBalanceGroup?: string;
  smartChargingEnabled?: boolean;
  totalEnergyDeliveredKwh?: number;
  downtimeMinutes?: number;
  locationId?: any;
  evses?: EvseItem[];
  connectors?: ConnectorItem[];
  ocppCapabilities?: {
    transportMode: string;
    isLiveHardwareConnected: boolean;
  };
}

export interface TariffRuleItem {
  _id: string;
  tariffId: string;
  name: string;
  dayType: 'All' | 'Weekday' | 'Weekend' | 'Holiday';
  daysOfWeek?: number[];
  startTime: string;
  endTime: string;
  timezone?: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  holidayDates?: string[];
  rateType: 'Peak' | 'OffPeak' | 'Standard';
  energyPricePerKwh?: number;
  timePricePerMinute?: number;
  multiplier: number;
  priority: number;
  isActive: boolean;
}

export interface TariffItem {
  _id: string;
  name: string;
  code: string;
  description?: string;
  currency: CurrencyCode;
  billingMethod?: 'Energy' | 'Time' | 'EnergyAndTime' | 'Flat';
  timezone?: string;
  applicableChargerTypes?: Array<'AC' | 'DC'>;
  applicableConnectors?: string[];
  scopeType: 'Organization' | 'Location' | 'Charger' | 'EVSE' | 'Connector';
  locationId?: any;
  chargerId?: any;
  connectorId?: any;
  evseId?: any;
  energyPricePerKwh: number;
  timePricePerMinute: number;
  sessionStartFee: number;
  fixedChargingFee: number;
  parkingFeePerMinute: number;
  idleFeePerMinute: number;
  idleGracePeriodMinutes: number;
  minimumChargingFee?: number;
  maximumSessionFee?: number | null;
  pricingComponents?: {
    energy?: boolean;
    time?: boolean;
    sessionStart?: boolean;
    fixedSession?: boolean;
    parking?: boolean;
    idle?: boolean;
    minimum?: boolean;
    maximum?: boolean;
  };
  taxInclusive?: boolean;
  taxConfigurationIds?: string[];
  taxRatePercent: number;
  serviceChargePercent: number;
  fleetDiscountPercent: number;
  membershipDiscountPercent: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  isDefault: boolean;
  status: 'Draft' | 'Active' | 'Scheduled' | 'Expired' | 'Archived' | 'Inactive';
  version?: number;
  rules?: TariffRuleItem[];
}

export interface TariffAssignmentItem {
  _id: string;
  tariffId: string | TariffItem;
  scopeType: 'Organization' | 'Location' | 'Charger' | 'EVSE' | 'Connector' | 'Fleet' | 'Membership';
  targetId?: string | null;
  membershipTier?: string | null;
  priority: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
  status: 'Active' | 'Inactive';
}

export interface ChargingSessionItem {
  _id: string;
  sessionId: string;
  transactionId: string;
  startTime: string;
  endTime?: string | null;
  meterStartKwh: number;
  meterStopKwh?: number | null;
  energyConsumedKwh: number;
  currentPowerKw: number;
  stateOfChargePercent: number;
  durationMinutes: number;
  parkingMinutes: number;
  idleMinutes: number;
  paymentMethod: string;
  paymentStatus: string;
  status: 'Preparing' | 'Active' | 'Suspended' | 'Completed' | 'Faulted' | 'Cancelled';
  authMethod: string;
  stopReason?: string;
  errorCode?: string;
  errorMessage?: string;
  locationId?: any;
  chargerId?: any;
  evseId?: any;
  connectorId?: any;
  driverId?: any;
  vehicleId?: any;
  fleetId?: any;
  tariffSnapshot: {
    name: string;
    code: string;
    currency: CurrencyCode;
    energyPricePerKwh: number;
    timePricePerMinute: number;
    sessionStartFee: number;
    fixedChargingFee: number;
    idleFeePerMinute: number;
    idleGracePeriodMinutes: number;
    taxRatePercent: number;
    serviceChargePercent: number;
    appliedDiscountPercent: number;
    appliedRuleName: string;
  };
  costBreakdown: {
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
  };
}
