import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { PERMISSIONS, ROLE_LIST, ROLE_PERMISSIONS, ROLES } from '../constants/roles.js';
import {
  AuditLog,
  Charger,
  ChargingSession,
  Connector,
  Driver,
  EnergyMeter,
  EVSE,
  Fleet,
  Invoice,
  Location,
  MaintenanceTicket,
  Notification,
  Organization,
  Payment,
  Permission,
  Promotion,
  PromotionRedemption,
  Reservation,
  RFIDCard,
  Role,
  Site,
  Tariff,
  TariffAssignment,
  TariffRule,
  TariffVersion,
  TaxConfiguration,
  Transaction,
  User,
  Vehicle,
  Wallet,
  WorkOrder,
} from '../models/index.js';
import { buildTariffSnapshot, calculateSessionCost } from '../services/tariffEngine.js';

export async function seedDatabase({ skipConnect = false } = {}) {
  if (!skipConnect) {
    await connectDatabase();
  }

  // Clear collections cleanly in dev/seed mode
  await Promise.all([
    Organization.deleteMany({}),
    Permission.deleteMany({}),
    Role.deleteMany({}),
    User.deleteMany({}),
    Location.deleteMany({}),
    Site.deleteMany({}),
    Charger.deleteMany({}),
    EVSE.deleteMany({}),
    Connector.deleteMany({}),
    Tariff.deleteMany({}),
    TariffRule.deleteMany({}),
    TariffAssignment.deleteMany({}),
    TariffVersion.deleteMany({}),
    Promotion.deleteMany({}),
    PromotionRedemption.deleteMany({}),
    TaxConfiguration.deleteMany({}),
    Fleet.deleteMany({}),
    Driver.deleteMany({}),
    Vehicle.deleteMany({}),
    RFIDCard.deleteMany({}),
    ChargingSession.deleteMany({}),
    Reservation.deleteMany({}),
    Wallet.deleteMany({}),
    Payment.deleteMany({}),
    Transaction.deleteMany({}),
    Invoice.deleteMany({}),
    MaintenanceTicket.deleteMany({}),
    WorkOrder.deleteMany({}),
    EnergyMeter.deleteMany({}),
    Notification.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);

  // 1. Permissions & System Roles
  const permDocs = Object.entries(PERMISSIONS).map(([key, code]) => {
    const [module, action] = code.split(':');
    return { code, module, action, description: `${action} access for ${module}` };
  });
  await Permission.insertMany(permDocs);

  const roleDocs = {};
  for (const roleName of ROLE_LIST) {
    roleDocs[roleName] = await Role.create({
      name: roleName,
      code: roleName,
      description: `System role: ${roleName}`,
      permissions: ROLE_PERMISSIONS[roleName] || [],
      isSystem: true,
    });
  }

  // 2. Two Organizations (Multi-Tenant Isolation)
  const [orgVolt, orgApex] = await Organization.create([
    {
      name: 'VoltCharge Mobility Grid',
      slug: 'voltcharge-grid',
      code: 'VOLT01',
      plan: 'Enterprise',
      defaultCurrency: 'INR',
      defaultTimezone: 'Asia/Kolkata',
      contactEmail: 'ops@voltcharge.io',
      contactPhone: '+91-80-44556677',
      address: '100 Feet Road, Indiranagar, Bengaluru 560038',
      taxId: '29AABCV1234F1Z5',
    },
    {
      name: 'Apex Gulf EV Network',
      slug: 'apex-gulf-ev',
      code: 'APEX02',
      plan: 'Growth',
      defaultCurrency: 'AED',
      defaultTimezone: 'Asia/Dubai',
      contactEmail: 'noc@apexev.ae',
      contactPhone: '+971-4-5550199',
      address: 'Sheikh Zayed Road, Dubai',
      taxId: 'TRN-100998877',
    },
  ]);

  // 3. Locations & Sites
  const locations = await Location.create([
    {
      organizationId: orgVolt._id,
      siteId: 'BLR-IND-01',
      name: 'Indiranagar SuperHub',
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      postalCode: '560038',
      address: '100 Feet Road, HAL 2nd Stage, Indiranagar',
      latitude: 12.9784,
      longitude: 77.6408,
      contactPerson: 'Arjun Menon',
      contactPhone: '+91-9845011223',
      parkingCapacity: 24,
      amenities: ['Cafe', 'Restroom', 'Wi-Fi', '24/7 Security', 'Covered Parking'],
      accessType: 'Public',
      status: 'Active',
      gridCapacityKw: 650,
      solarCapacityKw: 120,
    },
    {
      organizationId: orgVolt._id,
      siteId: 'BLR-ECITY-02',
      name: 'Electronic City Fleet Depot',
      country: 'India',
      state: 'Karnataka',
      city: 'Bengaluru',
      postalCode: '560100',
      address: 'Phase 1, Hosur Road, Electronic City',
      latitude: 12.8452,
      longitude: 77.6602,
      contactPerson: 'Priya Nair',
      contactPhone: '+91-9845099881',
      parkingCapacity: 40,
      amenities: ['Fleet Lounge', 'Restroom', '24/7 Security'],
      accessType: 'Restricted',
      status: 'Active',
      gridCapacityKw: 900,
      solarCapacityKw: 200,
    },
    {
      organizationId: orgVolt._id,
      siteId: 'MUM-BKC-03',
      name: 'BKC Financial Plaza Hub',
      country: 'India',
      state: 'Maharashtra',
      city: 'Mumbai',
      postalCode: '400051',
      address: 'G Block, Bandra Kurla Complex',
      latitude: 19.0653,
      longitude: 72.8682,
      contactPerson: 'Rohan Deshmukh',
      contactPhone: '+91-9820144556',
      parkingCapacity: 18,
      amenities: ['Valet', 'Cafe', 'Wi-Fi', 'Lounge'],
      accessType: 'Public',
      status: 'Active',
      gridCapacityKw: 500,
      solarCapacityKw: 50,
    },
    {
      organizationId: orgVolt._id,
      siteId: 'DEL-CYB-04',
      name: 'CyberHub Express Plaza',
      country: 'India',
      state: 'Haryana',
      city: 'Gurugram',
      postalCode: '122002',
      address: 'DLF Cyber City Phase 2',
      latitude: 28.495,
      longitude: 77.0895,
      contactPerson: 'Vikram Sethi',
      contactPhone: '+91-9811233445',
      parkingCapacity: 16,
      amenities: ['Food Court', 'Restroom', 'Wi-Fi'],
      accessType: 'Public',
      status: 'Maintenance',
      gridCapacityKw: 400,
      solarCapacityKw: 60,
    },
  ]);

  // Tenant 2 location (to prove strict tenant isolation)
  const apexLoc = await Location.create({
    organizationId: orgApex._id,
    siteId: 'DXB-MAR-01',
    name: 'Dubai Marina Ultra Hub',
    country: 'UAE',
    state: 'Dubai',
    city: 'Dubai',
    postalCode: '00000',
    address: 'Marina Walk, Dubai Marina',
    latitude: 25.0772,
    longitude: 55.1388,
    contactPerson: 'Tariq Al Mansoor',
    contactPhone: '+971-50-1234567',
    parkingCapacity: 20,
    amenities: ['Lounge', 'Wi-Fi'],
    accessType: 'Public',
    status: 'Active',
    gridCapacityKw: 800,
    solarCapacityKw: 150,
  });

  for (const loc of [...locations, apexLoc]) {
    await Site.create({
      organizationId: loc.organizationId,
      locationId: loc._id,
      siteCode: `${loc.siteId}-BAY1`,
      name: `${loc.name} Zone A`,
      electricalPanelLimitKw: loc.gridCapacityKw,
      parkingCapacity: loc.parkingCapacity,
      accessType: loc.accessType,
      status: loc.status,
    });
  }

  // 4. Chargers -> EVSEs -> Connectors (distinct collections!)
  const chargerConfigs = [
    {
      loc: locations[0],
      chargerId: 'VC-BLR-DC150-01',
      name: 'Indiranagar HyperCharge 150',
      serialNumber: 'ABB-T150-9001',
      manufacturer: 'ABB E-mobility',
      model: 'Terra 184',
      chargerType: 'DC',
      maxPowerKw: 150,
      maxVoltage: 920,
      maxCurrent: 375,
      portCount: 2,
      ocppVersion: '2.0.1',
      status: 'Online',
      standards: ['CCS2', 'CHAdeMO'],
    },
    {
      loc: locations[0],
      chargerId: 'VC-BLR-AC22-02',
      name: 'Indiranagar AC Dual 22',
      serialNumber: 'SCH-EV22-4412',
      manufacturer: 'Schneider Electric',
      model: 'EVlink Pro AC',
      chargerType: 'AC',
      maxPowerKw: 22,
      maxVoltage: 415,
      maxCurrent: 32,
      portCount: 2,
      ocppVersion: '1.6J',
      status: 'Online',
      standards: ['Type 2', 'Type 2'],
    },
    {
      loc: locations[1],
      chargerId: 'VC-EC-DC240-01',
      name: 'Depot Fleet Ultra 240',
      serialNumber: 'KEM-S240-7710',
      manufacturer: 'Kempower',
      model: 'Satellite 240',
      chargerType: 'DC',
      maxPowerKw: 240,
      maxVoltage: 1000,
      maxCurrent: 500,
      portCount: 2,
      ocppVersion: '2.0.1',
      status: 'Online',
      standards: ['CCS2', 'CCS2'],
    },
    {
      loc: locations[2],
      chargerId: 'VC-MUM-DC120-01',
      name: 'BKC Executive Fast 120',
      serialNumber: 'DEL-UFC120-219',
      manufacturer: 'Delta Electronics',
      model: 'UFC 120',
      chargerType: 'DC',
      maxPowerKw: 120,
      maxVoltage: 920,
      maxCurrent: 300,
      portCount: 2,
      ocppVersion: '2.0.1',
      status: 'Online',
      standards: ['CCS2', 'NACS'],
    },
    {
      loc: locations[3],
      chargerId: 'VC-DEL-DC60-01',
      name: 'CyberHub Dual 60',
      serialNumber: 'EXI-DC60-883',
      manufacturer: 'Exicom',
      model: 'Harmony Direct 60',
      chargerType: 'DC',
      maxPowerKw: 60,
      maxVoltage: 750,
      maxCurrent: 200,
      portCount: 2,
      ocppVersion: '1.6J',
      status: 'Faulted',
      downtimeMinutes: 95,
      standards: ['CCS2', 'GB/T'],
    },
    {
      loc: locations[2],
      chargerId: 'VC-MUM-AC11-02',
      name: 'BKC Pillar AC 11',
      serialNumber: 'WAL-CP11-552',
      manufacturer: 'Wallbox',
      model: 'Commander 2',
      chargerType: 'AC',
      maxPowerKw: 11,
      maxVoltage: 400,
      maxCurrent: 16,
      portCount: 1,
      ocppVersion: '1.6J',
      status: 'Offline',
      downtimeMinutes: 45,
      standards: ['Type 2'],
    },
  ];

  const createdChargers = [];
  const createdEvses = [];
  const createdConnectors = [];

  for (const cfg of chargerConfigs) {
    const ch = await Charger.create({
      organizationId: orgVolt._id,
      locationId: cfg.loc._id,
      chargerId: cfg.chargerId,
      name: cfg.name,
      serialNumber: cfg.serialNumber,
      manufacturer: cfg.manufacturer,
      model: cfg.model,
      chargerType: cfg.chargerType,
      maxPowerKw: cfg.maxPowerKw,
      maxVoltage: cfg.maxVoltage,
      maxCurrent: cfg.maxCurrent,
      portCount: cfg.portCount,
      ocppVersion: cfg.ocppVersion,
      status: cfg.status,
      downtimeMinutes: cfg.downtimeMinutes || 0,
      totalEnergyDeliveredKwh: cfg.chargerType === 'DC' ? 4280 : 940,
      lastHeartbeat: cfg.status === 'Offline' ? new Date(Date.now() - 3 * 3600 * 1000) : new Date(),
    });
    createdChargers.push(ch);

    for (let i = 1; i <= cfg.portCount; i++) {
      const evseStatus =
        cfg.status === 'Faulted'
          ? 'Faulted'
          : cfg.status === 'Offline'
            ? 'Unavailable'
            : 'Available';
      const evse = await EVSE.create({
        organizationId: orgVolt._id,
        locationId: cfg.loc._id,
        chargerId: ch._id,
        evseId: `${ch.chargerId}-E${i}`,
        evseNumber: i,
        maxPowerKw: cfg.maxPowerKw,
        meterSerial: `MTR-${ch.chargerId}-${i}`,
        status: evseStatus,
      });
      createdEvses.push(evse);

      const connStatus =
        cfg.status === 'Faulted'
          ? 'Faulted'
          : cfg.status === 'Offline'
            ? 'Unavailable'
            : 'Available';

      const conn = await Connector.create({
        organizationId: orgVolt._id,
        locationId: cfg.loc._id,
        chargerId: ch._id,
        evseId: evse._id,
        portId: `${ch.chargerId}-P${i}`,
        connectorId: i,
        standard: cfg.standards[i - 1] || 'CCS2',
        powerType: cfg.chargerType,
        maxPowerKw: cfg.maxPowerKw,
        maxVoltage: cfg.maxVoltage,
        maxCurrent: cfg.maxCurrent,
        status: connStatus,
        errorCode: cfg.status === 'Faulted' ? 'PowerSwitchFailure' : null,
        faultDescription:
          cfg.status === 'Faulted' ? 'DC contactor thermal trip detected during self-check' : null,
      });
      createdConnectors.push(conn);
    }
  }

  // 5. Tariffs & Time-of-Use Rules
  const [defaultTariff, dcFastTariff] = await Tariff.create([
    {
      organizationId: orgVolt._id,
      name: 'Standard Network Tariff',
      code: 'STD-INR-2026',
      description: 'Default AC & commercial charging tariff with idle fee protection',
      currency: 'INR',
      scopeType: 'Organization',
      energyPricePerKwh: 15,
      timePricePerMinute: 1,
      sessionStartFee: 10,
      fixedChargingFee: 0,
      parkingFeePerMinute: 0,
      idleFeePerMinute: 2,
      idleGracePeriodMinutes: 15,
      taxRatePercent: 18,
      serviceChargePercent: 2,
      isDefault: true,
      status: 'Active',
    },
    {
      organizationId: orgVolt._id,
      name: 'Indiranagar DC Ultra Tariff',
      code: 'DC-IND-150',
      description: 'High-power DC fast charging tariff at Indiranagar SuperHub',
      currency: 'INR',
      scopeType: 'Location',
      locationId: locations[0]._id,
      energyPricePerKwh: 21,
      timePricePerMinute: 1.5,
      sessionStartFee: 20,
      fixedChargingFee: 0,
      parkingFeePerMinute: 0,
      idleFeePerMinute: 5,
      idleGracePeriodMinutes: 10,
      taxRatePercent: 18,
      serviceChargePercent: 2,
      isDefault: false,
      status: 'Active',
    },
  ]);

  await TariffRule.create([
    {
      organizationId: orgVolt._id,
      tariffId: defaultTariff._id,
      name: 'Evening Peak Window',
      dayType: 'Weekday',
      startTime: '17:00',
      endTime: '22:00',
      rateType: 'Peak',
      energyPricePerKwh: 18,
      timePricePerMinute: 1.5,
      multiplier: 1.2,
      priority: 1,
    },
    {
      organizationId: orgVolt._id,
      tariffId: defaultTariff._id,
      name: 'Night Off-Peak Discount',
      dayType: 'All',
      startTime: '23:00',
      endTime: '06:00',
      rateType: 'OffPeak',
      energyPricePerKwh: 11,
      timePricePerMinute: 0.5,
      multiplier: 0.75,
      priority: 2,
    },
  ]);

  const gstConfiguration = await TaxConfiguration.create({
    organizationId: orgVolt._id,
    name: 'India GST',
    code: 'GST-IN-18',
    taxType: 'GST',
    ratePercent: 18,
    taxInclusive: false,
    effectiveFrom: new Date(),
    status: 'Active',
  });
  for (const tariff of [defaultTariff, dcFastTariff]) {
    tariff.taxConfigurationIds = [gstConfiguration._id];
    await tariff.save();
  }
  await TariffAssignment.create([
    {
      organizationId: orgVolt._id,
      tariffId: defaultTariff._id,
      scopeType: 'Organization',
      effectiveFrom: new Date(),
      status: 'Active',
    },
    {
      organizationId: orgVolt._id,
      tariffId: dcFastTariff._id,
      scopeType: 'Location',
      targetId: locations[0]._id,
      effectiveFrom: new Date(),
      status: 'Active',
    },
  ]);

  // 6. Fleets, Drivers, Vehicles, RFID, Wallets
  const [fleetBlue, fleetGreen] = await Fleet.create([
    {
      organizationId: orgVolt._id,
      name: 'BluSmart Commercial Cab Fleet',
      code: 'FLT-BLU',
      companyName: 'BluSmart Mobility Pvt Ltd',
      contactName: 'Karan Malhotra',
      contactEmail: 'fleet@blusmart-demo.in',
      contactPhone: '+91-9876543210',
      billingCycle: 'Monthly',
      discountPercent: 12,
      monthlyBudget: 450000,
      status: 'Active',
    },
    {
      organizationId: orgVolt._id,
      name: 'GreenLine Last-Mile Logistics',
      code: 'FLT-GRN',
      companyName: 'GreenLine Express Logistics',
      contactName: 'Sneha Kulkarni',
      contactEmail: 'ops@greenline-demo.in',
      contactPhone: '+91-9876501122',
      billingCycle: 'Weekly',
      discountPercent: 8,
      monthlyBudget: 250000,
      status: 'Active',
    },
  ]);
  await Promotion.create({
    organizationId: orgVolt._id,
    name: 'BluSmart fleet discount',
    discountType: 'Percentage',
    value: 5,
    currency: 'INR',
    minimumTransactionAmount: 0,
    fleetIds: [fleetBlue._id],
    startsAt: new Date(),
    status: 'Active',
  });

  const drivers = await Driver.create([
    {
      organizationId: orgVolt._id,
      fleetId: fleetBlue._id,
      driverCode: 'DRV-1001',
      name: 'Aarav Sharma',
      email: 'aarav.driver@voltcharge.io',
      phone: '+91-9900112233',
      licenseNumber: 'KA03-2021-889123',
      membershipTier: 'Gold',
      totalEnergyKwh: 1420.5,
      totalSessions: 46,
    },
    {
      organizationId: orgVolt._id,
      fleetId: fleetBlue._id,
      driverCode: 'DRV-1002',
      name: 'Meera Krishnan',
      email: 'meera.k@voltcharge.io',
      phone: '+91-9900223344',
      licenseNumber: 'KA01-2020-445612',
      membershipTier: 'Enterprise',
      totalEnergyKwh: 980.2,
      totalSessions: 31,
    },
    {
      organizationId: orgVolt._id,
      fleetId: fleetGreen._id,
      driverCode: 'DRV-1003',
      name: 'Kabir Verma',
      email: 'kabir.v@voltcharge.io',
      phone: '+91-9900334455',
      licenseNumber: 'MH02-2022-773311',
      membershipTier: 'Silver',
      totalEnergyKwh: 612.8,
      totalSessions: 19,
    },
  ]);

  const vehicles = await Vehicle.create([
    {
      organizationId: orgVolt._id,
      driverId: drivers[0]._id,
      fleetId: fleetBlue._id,
      make: 'Tata',
      model: 'Nexon EV Max',
      year: 2025,
      vin: 'MAT631200R1004521',
      licensePlate: 'KA-03-EV-4421',
      batteryCapacityKwh: 40.5,
      maxAcPowerKw: 7.2,
      maxDcPowerKw: 50,
      supportedConnectors: ['CCS2', 'Type 2'],
    },
    {
      organizationId: orgVolt._id,
      driverId: drivers[1]._id,
      fleetId: fleetBlue._id,
      make: 'Hyundai',
      model: 'Ioniq 5',
      year: 2025,
      vin: 'KMHKR81C5RU019283',
      licensePlate: 'KA-01-EV-9009',
      batteryCapacityKwh: 72.6,
      maxAcPowerKw: 11,
      maxDcPowerKw: 235,
      supportedConnectors: ['CCS2', 'Type 2'],
    },
    {
      organizationId: orgVolt._id,
      driverId: drivers[2]._id,
      fleetId: fleetGreen._id,
      make: 'MG',
      model: 'ZS EV',
      year: 2024,
      vin: 'LSJA24U69RN004122',
      licensePlate: 'MH-02-EV-7710',
      batteryCapacityKwh: 50.3,
      maxAcPowerKw: 7.4,
      maxDcPowerKw: 76,
      supportedConnectors: ['CCS2', 'Type 2'],
    },
  ]);

  const rfids = await RFIDCard.create([
    {
      organizationId: orgVolt._id,
      uid: 'E00401509A8812C1',
      cardNumber: 'VC-RFID-8812',
      label: 'Aarav Fleet Primary',
      driverId: drivers[0]._id,
      fleetId: fleetBlue._id,
      status: 'Active',
    },
    {
      organizationId: orgVolt._id,
      uid: 'E00401509A8819D4',
      cardNumber: 'VC-RFID-8819',
      label: 'Meera Executive Tag',
      driverId: drivers[1]._id,
      fleetId: fleetBlue._id,
      status: 'Active',
    },
  ]);

  await Wallet.create([
    { organizationId: orgVolt._id, driverId: drivers[0]._id, balance: 4850, currency: 'INR' },
    { organizationId: orgVolt._id, driverId: drivers[1]._id, balance: 9200, currency: 'INR' },
    { organizationId: orgVolt._id, driverId: drivers[2]._id, balance: 2150, currency: 'INR' },
    { organizationId: orgVolt._id, fleetId: fleetBlue._id, balance: 185000, currency: 'INR' },
  ]);

  // 7. Users for ALL 7 RBAC Roles
  const demoPassword = 'Password@123';
  const users = await User.create([
    {
      organizationId: orgVolt._id,
      name: 'Rayan Syed (Super Admin)',
      email: 'superadmin@voltcharge.io',
      password: demoPassword,
      role: ROLES.SUPER_ADMIN,
      roleRef: roleDocs[ROLES.SUPER_ADMIN]._id,
      phone: '+91-9800000001',
    },
    {
      organizationId: orgVolt._id,
      name: 'Ananya Rao (Admin)',
      email: 'admin@voltcharge.io',
      password: demoPassword,
      role: ROLES.ADMIN,
      roleRef: roleDocs[ROLES.ADMIN]._id,
      phone: '+91-9800000002',
    },
    {
      organizationId: orgVolt._id,
      name: 'Siddharth Kapoor (CPO)',
      email: 'cpo@voltcharge.io',
      password: demoPassword,
      role: ROLES.CPO,
      roleRef: roleDocs[ROLES.CPO]._id,
      phone: '+91-9800000003',
    },
    {
      organizationId: orgVolt._id,
      name: 'Karan Malhotra (Fleet Manager)',
      email: 'fleet@voltcharge.io',
      password: demoPassword,
      role: ROLES.FLEET_MANAGER,
      roleRef: roleDocs[ROLES.FLEET_MANAGER]._id,
      fleetId: fleetBlue._id,
      phone: '+91-9800000004',
    },
    {
      organizationId: orgVolt._id,
      name: 'Arjun Menon (Site Manager)',
      email: 'site@voltcharge.io',
      password: demoPassword,
      role: ROLES.SITE_MANAGER,
      roleRef: roleDocs[ROLES.SITE_MANAGER]._id,
      assignedLocationIds: [locations[0]._id, locations[1]._id],
      phone: '+91-9800000005',
    },
    {
      organizationId: orgVolt._id,
      name: 'Neha Joshi (Support Agent)',
      email: 'support@voltcharge.io',
      password: demoPassword,
      role: ROLES.SUPPORT_AGENT,
      roleRef: roleDocs[ROLES.SUPPORT_AGENT]._id,
      phone: '+91-9800000006',
    },
    {
      organizationId: orgVolt._id,
      name: 'Aarav Sharma (Driver)',
      email: 'driver@voltcharge.io',
      password: demoPassword,
      role: ROLES.DRIVER,
      roleRef: roleDocs[ROLES.DRIVER]._id,
      driverId: drivers[0]._id,
      phone: '+91-9900112233',
    },
    {
      organizationId: orgApex._id,
      name: 'Tariq Al Mansoor (Apex Admin)',
      email: 'admin@apexev.ae',
      password: demoPassword,
      role: ROLES.ADMIN,
      roleRef: roleDocs[ROLES.ADMIN]._id,
      timezone: 'Asia/Dubai',
    },
  ]);

  drivers[0].userId = users[6]._id;
  await drivers[0].save();

  // 8. Historical & Live Charging Sessions + Payments + Transactions + Invoices
  const snapshotStd = await buildTariffSnapshot(defaultTariff, { fleetDiscountPercent: 12 });
  const snapshotDc = await buildTariffSnapshot(dcFastTariff, { fleetDiscountPercent: 12 });

  const historicalSpecs = [
    { daysAgo: 6, energy: 34.2, duration: 42, idle: 0, driverIdx: 0, connIdx: 0, snap: snapshotDc, method: 'Wallet' },
    { daysAgo: 5, energy: 58.6, duration: 38, idle: 5, driverIdx: 1, connIdx: 4, snap: snapshotStd, method: 'FleetInvoice' },
    { daysAgo: 4, energy: 18.4, duration: 55, idle: 18, driverIdx: 2, connIdx: 2, snap: snapshotStd, method: 'UPI' },
    { daysAgo: 3, energy: 46.8, duration: 31, idle: 0, driverIdx: 1, connIdx: 6, snap: snapshotStd, method: 'Card' },
    { daysAgo: 2, energy: 29.5, duration: 28, idle: 0, driverIdx: 0, connIdx: 0, snap: snapshotDc, method: 'RFID' },
    { daysAgo: 1, energy: 64.1, duration: 44, idle: 12, driverIdx: 1, connIdx: 4, snap: snapshotStd, method: 'FleetInvoice' },
  ];

  for (let idx = 0; idx < historicalSpecs.length; idx++) {
    const spec = historicalSpecs[idx];
    const conn = createdConnectors[spec.connIdx];
    const driver = drivers[spec.driverIdx];
    const vehicle = vehicles[spec.driverIdx];
    const startTime = new Date(Date.now() - spec.daysAgo * 24 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + spec.duration * 60000);
    const cost = calculateSessionCost(spec.snap, {
      energyConsumedKwh: spec.energy,
      durationMinutes: spec.duration,
      idleMinutes: spec.idle,
    });

    const ses = await ChargingSession.create({
      organizationId: orgVolt._id,
      locationId: conn.locationId,
      chargerId: conn.chargerId,
      evseId: conn.evseId,
      connectorId: conn._id,
      driverId: driver._id,
      vehicleId: vehicle._id,
      fleetId: driver.fleetId,
      rfidCardId: rfids[0]._id,
      tariffId: spec.snap.tariffId,
      sessionId: `SES-SEED-0${idx + 1}`,
      transactionId: `OCPP-TX-0${idx + 1}`,
      startTime,
      endTime,
      meterStartKwh: 100 + idx * 50,
      meterStopKwh: 100 + idx * 50 + spec.energy,
      energyConsumedKwh: spec.energy,
      currentPowerKw: 0,
      stateOfChargePercent: 88,
      durationMinutes: spec.duration,
      idleMinutes: spec.idle,
      tariffSnapshot: spec.snap,
      costBreakdown: cost,
      paymentMethod: spec.method,
      paymentStatus: 'Captured',
      status: 'Completed',
      stopReason: 'EVDisconnected',
      authMethod: spec.method === 'RFID' ? 'RFID' : 'App',
    });

    const pay = await Payment.create({
      organizationId: orgVolt._id,
      driverId: driver._id,
      fleetId: driver.fleetId,
      sessionId: ses._id,
      amount: cost.totalAmount,
      currency: 'INR',
      method: spec.method,
      gateway: 'Razorpay',
      gatewayPaymentId: `PAY-SEED-0${idx + 1}`,
      status: 'Captured',
    });

    const inv = await Invoice.create({
      organizationId: orgVolt._id,
      invoiceNumber: `VC-INV-2026-00${idx + 1}`,
      driverId: driver._id,
      fleetId: driver.fleetId,
      sessionId: ses._id,
      billingPeriodStart: startTime,
      billingPeriodEnd: endTime,
      lineItems: [
        {
          description: `Energy Consumed (${spec.energy} kWh)`,
          quantity: spec.energy,
          unit: 'kWh',
          unitPrice: spec.snap.energyPricePerKwh,
          amount: cost.energyCost,
        },
        {
          description: `Session & Time Fee (${spec.duration} min)`,
          quantity: 1,
          unit: 'session',
          unitPrice: cost.timeCost + cost.sessionStartFee,
          amount: cost.timeCost + cost.sessionStartFee,
        },
      ],
      subtotal: cost.subtotal,
      discountTotal: cost.discountAmount,
      serviceCharge: cost.serviceCharge,
      taxRatePercent: spec.snap.taxRatePercent,
      taxAmount: cost.taxAmount,
      totalAmount: cost.totalAmount,
      currency: 'INR',
      status: 'Paid',
      issuedAt: endTime,
      paidAt: endTime,
    });

    await Transaction.create({
      organizationId: orgVolt._id,
      transactionRef: `TXN-SEED-0${idx + 1}`,
      type: 'SessionCharge',
      direction: 'Credit',
      driverId: driver._id,
      fleetId: driver.fleetId,
      sessionId: ses._id,
      paymentId: pay._id,
      invoiceId: inv._id,
      amount: cost.totalAmount,
      currency: 'INR',
      paymentMethod: spec.method,
      status: 'Completed',
      description: `Charging session ${ses.sessionId} (${spec.energy} kWh)`,
      processedAt: endTime,
    });
  }

  // Create 2 LIVE active charging sessions on distinct connectors
  const liveConn1 = createdConnectors[0]; // Indiranagar 150kW P1
  const liveConn2 = createdConnectors[4]; // Depot 240kW P1

  const liveSession1 = await ChargingSession.create({
    organizationId: orgVolt._id,
    locationId: liveConn1.locationId,
    chargerId: liveConn1.chargerId,
    evseId: liveConn1.evseId,
    connectorId: liveConn1._id,
    driverId: drivers[0]._id,
    vehicleId: vehicles[0]._id,
    fleetId: fleetBlue._id,
    tariffId: dcFastTariff._id,
    sessionId: 'SES-LIVE-901',
    transactionId: 'OCPP-LIVE-901',
    startTime: new Date(Date.now() - 22 * 60000),
    meterStartKwh: 420.5,
    energyConsumedKwh: 19.8,
    currentPowerKw: 48.6,
    stateOfChargePercent: 71,
    durationMinutes: 22,
    tariffSnapshot: snapshotDc,
    costBreakdown: calculateSessionCost(snapshotDc, { energyConsumedKwh: 19.8, durationMinutes: 22 }),
    paymentMethod: 'Wallet',
    paymentStatus: 'Pending',
    status: 'Active',
    authMethod: 'App',
  });

  liveConn1.status = 'Charging';
  liveConn1.currentSessionId = liveSession1._id;
  await liveConn1.save();
  await EVSE.findByIdAndUpdate(liveConn1.evseId, { status: 'Occupied' });

  const liveSession2 = await ChargingSession.create({
    organizationId: orgVolt._id,
    locationId: liveConn2.locationId,
    chargerId: liveConn2.chargerId,
    evseId: liveConn2.evseId,
    connectorId: liveConn2._id,
    driverId: drivers[1]._id,
    vehicleId: vehicles[1]._id,
    fleetId: fleetBlue._id,
    tariffId: defaultTariff._id,
    sessionId: 'SES-LIVE-902',
    transactionId: 'OCPP-LIVE-902',
    startTime: new Date(Date.now() - 14 * 60000),
    meterStartKwh: 880.0,
    energyConsumedKwh: 32.4,
    currentPowerKw: 178.4,
    stateOfChargePercent: 64,
    durationMinutes: 14,
    tariffSnapshot: snapshotStd,
    costBreakdown: calculateSessionCost(snapshotStd, { energyConsumedKwh: 32.4, durationMinutes: 14 }),
    paymentMethod: 'FleetInvoice',
    paymentStatus: 'Pending',
    status: 'Active',
    authMethod: 'RFID',
  });

  liveConn2.status = 'Charging';
  liveConn2.currentSessionId = liveSession2._id;
  await liveConn2.save();
  await EVSE.findByIdAndUpdate(liveConn2.evseId, { status: 'Occupied' });

  // 9. Reservations
  const resConn = createdConnectors[6]; // BKC P1
  await Reservation.create({
    organizationId: orgVolt._id,
    locationId: resConn.locationId,
    chargerId: resConn.chargerId,
    evseId: resConn.evseId,
    connectorId: resConn._id,
    driverId: drivers[2]._id,
    vehicleId: vehicles[2]._id,
    reservationCode: 'RSV-BKC-401',
    startTime: new Date(Date.now() + 2 * 3600 * 1000),
    endTime: new Date(Date.now() + 3 * 3600 * 1000),
    expiresAt: new Date(Date.now() + 2.25 * 3600 * 1000),
    reservationFee: 50,
    currency: 'INR',
    status: 'Confirmed',
  });

  // 10. Maintenance Tickets & Work Orders
  const ticket1 = await MaintenanceTicket.create({
    organizationId: orgVolt._id,
    ticketNumber: 'TKT-DEL-991',
    locationId: locations[3]._id,
    chargerId: createdChargers[4]._id,
    title: 'DC Contactor Thermal Trip on CyberHub 60kW',
    description: 'Charger reported PowerSwitchFailure during morning ramp test. Needs relay replacement.',
    category: 'Hardware',
    priority: 'Critical',
    status: 'InProgress',
    reportedBy: users[4]._id,
    assignedTo: users[5]._id,
    downtimeMinutes: 95,
  });

  await WorkOrder.create({
    organizationId: orgVolt._id,
    workOrderNumber: 'WO-DEL-304',
    ticketId: ticket1._id,
    locationId: locations[3]._id,
    chargerId: createdChargers[4]._id,
    technicianName: 'Deepak Nair',
    technicianPhone: '+91-9811002299',
    title: 'Replace 250A DC Contactor & Inspect Thermal Sensor',
    instructions: 'Isolate main AC breaker before opening cabinet. Run OCPP self-test after swap.',
    scheduledDate: new Date(Date.now() + 4 * 3600 * 1000),
    status: 'Dispatched',
    partsUsed: ['250A DC Contactor', 'PT1000 Thermal Probe'],
    laborCost: 3500,
  });

  // 11. Energy Meter telemetry (last 12 hours)
  const meterDocs = [];
  for (let h = 11; h >= 0; h--) {
    const ts = new Date(Date.now() - h * 3600 * 1000);
    const activeKw = Math.round((140 + Math.sin(h / 2) * 55) * 10) / 10;
    const solarKw = h >= 2 && h <= 8 ? Math.round((45 + Math.cos(h) * 20) * 10) / 10 : 0;
    meterDocs.push({
      organizationId: orgVolt._id,
      locationId: locations[0]._id,
      chargerId: createdChargers[0]._id,
      timestamp: ts,
      activePowerKw: activeKw,
      energyDeliveredKwh: Math.round(activeKw * 0.85 * 10) / 10,
      gridImportKw: Math.max(0, Math.round((activeKw - solarKw) * 10) / 10),
      solarGenerationKw: solarKw,
      voltage: 412,
      current: Math.round((activeKw * 1000) / 412),
      loadFactorPercent: Math.min(100, Math.round((activeKw / 650) * 100)),
    });
  }
  await EnergyMeter.insertMany(meterDocs);

  // 12. Notifications & Audit Logs
  await Notification.create([
    {
      organizationId: orgVolt._id,
      title: 'Charger Fault Detected',
      message: 'VC-DEL-DC60-01 (CyberHub Dual 60) entered Faulted state: PowerSwitchFailure',
      type: 'ChargerFault',
      severity: 'error',
      link: '/maintenance',
    },
    {
      organizationId: orgVolt._id,
      title: '2 Live Sessions Active',
      message: 'Indiranagar 150kW and Depot 240kW are actively delivering 227.0 kW combined.',
      type: 'Session',
      severity: 'info',
      link: '/sessions',
    },
  ]);

  await AuditLog.create([
    {
      organizationId: orgVolt._id,
      actorId: users[0]._id,
      actorName: users[0].name,
      actorEmail: users[0].email,
      actorRole: users[0].role,
      action: 'SYSTEM_SEEDED',
      resourceType: 'Organization',
      resourceId: orgVolt._id.toString(),
      details: { locations: locations.length, chargers: createdChargers.length },
    },
  ]);

  console.log('[Seed] VoltCharge database seeded successfully.');
  if (!skipConnect) {
    await disconnectDatabase();
  }
}

export async function seedDatabaseIfEmpty() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Cannot seed demo data before connecting to MongoDB.');

  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  const populatedCollections = await Promise.all(
    collections
      .filter(({ name }) => !name.startsWith('system.'))
      .map(({ name }) => db.collection(name).findOne({}, { projection: { _id: 1 } }))
  );
  if (populatedCollections.some(Boolean)) return false;

  await seedDatabase({ skipConnect: true });
  return true;
}

// Run directly via CLI: node src/seeds/seedData.js
if (process.argv[1] && process.argv[1].endsWith('seedData.js')) {
  seedDatabase().catch((err) => {
    console.error('[Seed] Error:', err);
    process.exit(1);
  });
}
