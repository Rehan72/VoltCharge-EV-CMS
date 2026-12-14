import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5513),
  mongodbUri: process.env.MONGODB_URI || 'mongodb+srv://syedrehanhaque1994_db_user:HbNAFG1BfIAPuA3L@cluster0.s8vy1pu.mongodb.net/',
  jwtSecret: process.env.JWT_SECRET || 'voltcharge-dev-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  defaultCurrency: process.env.DEFAULT_CURRENCY || 'INR',
  defaultTimezone: process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata',
  useInMemoryDb: process.env.USE_IN_MEMORY_DB === 'true',
  ocppSimulationMode: process.env.OCPP_SIMULATION_MODE !== 'false',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
};
