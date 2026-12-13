import mongoose from 'mongoose';
import { env } from './env.js';

let memoryServer: any = null;

export async function connectDatabase({ forceMemory = false } = {}) {
  let uri = env.mongodbUri;

  if (forceMemory || env.useInMemoryDb) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri();
    console.log(`[API DB] Started in-memory MongoDB at ${uri}`);
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  console.log('[API DB] Connected to MongoDB');
  return mongoose.connection;
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
