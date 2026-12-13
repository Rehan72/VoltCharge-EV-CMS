import { Redis } from 'ioredis';
import { env } from './env.js';

class MemoryCacheFallback {
  private store = new Map<string, { value: string; expiresAt?: number }>();

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, _mode?: string, ttlSeconds?: number): Promise<'OK'> {
    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined;
    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }
}

let redisClient: Redis | MemoryCacheFallback = new MemoryCacheFallback();
let usingRedis = false;

export async function initRedis() {
  if (!env.redisUrl || env.nodeEnv === 'test') {
    return redisClient;
  }
  try {
    const client = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      retryStrategy: () => null,
    });
    await client.connect();
    await client.ping();
    redisClient = client;
    usingRedis = true;
    console.log('[Redis] Connected successfully');
  } catch {
    console.warn('[Redis] Unavailable; using in-memory cache fallback');
    redisClient = new MemoryCacheFallback();
    usingRedis = false;
  }
  return redisClient;
}

export function getCache() {
  return redisClient;
}

export function isRedisActive() {
  return usingRedis;
}
