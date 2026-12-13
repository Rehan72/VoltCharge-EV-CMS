import { z } from 'zod';
import {
  ACCESS_TYPES,
  CHARGER_POWER_RATINGS,
  CHARGER_TYPES,
  CONNECTOR_STANDARDS,
  LOCATION_STATUSES,
  OCPP_VERSIONS,
} from '../constants/statuses.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID');
const dateValue = z.union([z.string().date(), z.string().datetime({ offset: true })]);
const timeValue = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:mm format');

const operatingHoursSchema = z
  .object({
    is24x7: z.boolean().default(true),
    openTime: timeValue.optional(),
    closeTime: timeValue.optional(),
  })
  .strict()
  .superRefine((hours, ctx) => {
    if (!hours.is24x7 && (!hours.openTime || !hours.closeTime)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Opening and closing times are required when the site is not open 24/7',
      });
    }
  });

const locationFields = {
  siteId: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  postalCode: z.string().trim().min(3).max(20),
  address: z.string().trim().min(5).max(500),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  photos: z.array(z.string().trim().min(1).max(2048)).max(20).optional(),
  contactPerson: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  operatingHours: operatingHoursSchema.optional(),
  parkingCapacity: z.number().int().min(0).max(100000).optional(),
  amenities: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  accessType: z.enum(ACCESS_TYPES).optional(),
  status: z.enum(LOCATION_STATUSES).optional(),
  gridCapacityKw: z.number().finite().min(0).max(1000000).optional(),
  solarCapacityKw: z.number().finite().min(0).max(1000000).optional(),
  operatorName: z.string().trim().max(120).optional(),
};

export const locationSchema = z.object(locationFields).strict();

export const locationUpdateSchema = z
  .object({
    ...locationFields,
    operatingHours: z
      .object({
        is24x7: z.boolean().optional(),
        openTime: timeValue.optional(),
        closeTime: timeValue.optional(),
      })
      .strict()
      .optional(),
  })
  .omit({ siteId: true })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one location field is required')
  .superRefine((value, ctx) => {
    if (
      value.operatingHours?.is24x7 === false &&
      (!value.operatingHours.openTime || !value.operatingHours.closeTime)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['operatingHours'],
        message: 'Opening and closing times are required when the site is not open 24/7',
      });
    }
  });

const chargerFields = {
  locationId: objectId,
  siteId: objectId.nullable().optional(),
  chargerId: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  serialNumber: z.string().trim().min(3).max(80),
  manufacturer: z.string().trim().min(2).max(100),
  model: z.string().trim().min(1).max(100),
  chargerType: z.enum(CHARGER_TYPES),
  maxPowerKw: z.number().finite().refine((value) => CHARGER_POWER_RATINGS.includes(value), {
    message: `Power must be one of: ${CHARGER_POWER_RATINGS.join(', ')} kW`,
  }),
  maxVoltage: z.number().finite().min(100).max(1200),
  maxCurrent: z.number().finite().min(10).max(1000),
  portCount: z.number().int().min(1).max(12),
  protocol: z.enum(['OCPP', 'ISO15118', 'Proprietary']).optional(),
  ocppVersion: z.enum(OCPP_VERSIONS).optional(),
  firmwareVersion: z.string().trim().max(80).optional(),
  networkConnectivity: z.enum(['4G/LTE', 'Ethernet', 'Wi-Fi', '5G']).optional(),
  ipAddress: z.string().ip().optional(),
  installationDate: dateValue.optional(),
  warrantyDate: dateValue.optional(),
  loadBalanceGroup: z.string().trim().max(80).optional(),
  smartChargingEnabled: z.boolean().optional(),
  autoProvisionPorts: z.boolean().optional(),
  defaultConnectorStandard: z.enum(CONNECTOR_STANDARDS).optional(),
};

export const chargerSchema = z
  .object(chargerFields)
  .strict()
  .superRefine((charger, ctx) => {
    if (charger.maxPowerKw > (charger.maxVoltage * charger.maxCurrent) / 1000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxPowerKw'],
        message: 'Rated power cannot exceed the voltage/current capacity',
      });
    }
    if (charger.defaultConnectorStandard) {
      const acStandards = ['Type 2', 'GB/T', 'NACS'];
      const dcStandards = ['CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'];
      const compatible = charger.chargerType === 'AC' ? acStandards : dcStandards;
      if (!compatible.includes(charger.defaultConnectorStandard)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['defaultConnectorStandard'],
          message: `Connector standard is not compatible with ${charger.chargerType} chargers`,
        });
      }
    }
    if (
      charger.installationDate &&
      charger.warrantyDate &&
      new Date(charger.warrantyDate) < new Date(charger.installationDate)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['warrantyDate'],
        message: 'Warranty date cannot be before installation date',
      });
    }
  });

export const chargerUpdateSchema = z
  .object({
    name: chargerFields.name.optional(),
    serialNumber: chargerFields.serialNumber.optional(),
    manufacturer: chargerFields.manufacturer.optional(),
    model: chargerFields.model.optional(),
    protocol: chargerFields.protocol,
    ocppVersion: chargerFields.ocppVersion,
    firmwareVersion: chargerFields.firmwareVersion,
    networkConnectivity: chargerFields.networkConnectivity,
    ipAddress: chargerFields.ipAddress,
    installationDate: chargerFields.installationDate,
    warrantyDate: chargerFields.warrantyDate,
    loadBalanceGroup: chargerFields.loadBalanceGroup,
    smartChargingEnabled: chargerFields.smartChargingEnabled,
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'At least one charger field is required');

export const evseSchema = z
  .object({
    locationId: objectId,
    chargerId: objectId,
    evseId: z.string().trim().min(2).max(40),
    evseNumber: z.number().int().min(1).max(12),
    maxPowerKw: z.number().finite().min(1).max(1000),
    meterSerial: z.string().trim().max(80).optional(),
    status: z.enum(['Available', 'Faulted', 'Unavailable', 'Maintenance']).optional(),
  })
  .strict();

export const connectorSchema = z
  .object({
    locationId: objectId,
    chargerId: objectId,
    evseId: objectId,
    portId: z.string().trim().min(2).max(40),
    connectorId: z.number().int().min(1).max(12),
    standard: z.enum(CONNECTOR_STANDARDS),
    powerType: z.enum(CHARGER_TYPES),
    maxPowerKw: z.number().finite().min(1).max(1000),
    maxVoltage: z.number().finite().min(100).max(1200),
    maxCurrent: z.number().finite().min(6).max(1000),
    status: z.enum(['Available', 'Unavailable', 'Faulted']).optional(),
    errorCode: z.string().trim().max(100).nullable().optional(),
    faultDescription: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .superRefine((connector, ctx) => {
    if (connector.maxPowerKw > (connector.maxVoltage * connector.maxCurrent) / 1000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxPowerKw'],
        message: 'Rated power cannot exceed the voltage/current capacity',
      });
    }
    const acStandards = ['Type 2', 'GB/T', 'NACS'];
    const dcStandards = ['CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'];
    const compatible = connector.powerType === 'AC' ? acStandards : dcStandards;
    if (!compatible.includes(connector.standard)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['standard'],
        message: `Connector standard is not compatible with ${connector.powerType} power`,
      });
    }
    if (
      connector.status === 'Faulted' &&
      !connector.errorCode &&
      !connector.faultDescription
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['faultDescription'],
        message: 'A fault code or description is required for a faulted connector',
      });
    }
  });

export const connectorStatusSchema = z
  .object({
    status: z.enum(['Available', 'Unavailable', 'Faulted']),
    errorCode: z.string().trim().max(100).nullable().optional(),
    faultDescription: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.status === 'Faulted' && !value.errorCode && !value.faultDescription) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['faultDescription'],
        message: 'A fault code or description is required for a faulted connector',
      });
    }
  });

export const remoteChargerActionSchema = z
  .object({
    action: z.enum(['Reset', 'ChangeAvailability']),
    status: z.enum(['Online', 'Offline', 'Maintenance']).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.action === 'ChangeAvailability' && !value.status) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Status is required for ChangeAvailability',
      });
    }
    if (value.action === 'Reset' && value.status) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Status is not accepted for Reset',
      });
    }
  });

export const infrastructureIdParamsSchema = z
  .object({ id: objectId })
  .strict();
