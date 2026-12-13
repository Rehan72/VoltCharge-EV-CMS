import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/voltcharge',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || 'voltcharge-dev-access-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30m',
  refreshTokenSecret: process.env.REFRESH_TOKEN_SECRET || 'voltcharge-dev-refresh-secret',
  refreshTokenExpiresDays: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS || 7),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  gatewaySharedSecret: process.env.GATEWAY_SHARED_SECRET || 'voltcharge-gateway-secret',
  webhookSecret: process.env.WEBHOOK_SECRET || 'voltcharge-webhook-secret',
  ocppGatewayUrl: process.env.OCPP_GATEWAY_URL || 'http://127.0.0.1:9220',
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true',
};
