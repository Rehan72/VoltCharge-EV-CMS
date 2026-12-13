export const PLATFORM_DEFAULTS = {
  appName: 'VoltCharge',
  defaultCurrency: 'INR',
  defaultTimezone: 'Asia/Kolkata',
  ocppSupportedVersions: ['1.6J', '2.0.1'] as const,
  powerRatingsKw: [3.3, 7.4, 11, 22, 30, 60, 120, 150, 240, 350] as const,
  connectorStandards: ['Type 2', 'CCS2', 'CCS1', 'CHAdeMO', 'GB/T', 'NACS'] as const,
};
