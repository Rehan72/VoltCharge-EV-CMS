import axios, { type AxiosInstance } from 'axios';

export interface ClientConfig {
  baseURL: string;
  getToken: () => Promise<string | null> | string | null;
  getTenantId?: () => Promise<string | null> | string | null;
  onUnauthorized?: () => void;
}

export function createVoltChargeClient(config: ClientConfig): AxiosInstance {
  const instance = axios.create({
    baseURL: config.baseURL,
    timeout: 15000,
  });

  instance.interceptors.request.use(async (req) => {
    const token = await config.getToken();
    if (token) {
      req.headers.Authorization = `Bearer ${token}`;
    }
    const tenantId = config.getTenantId ? await config.getTenantId() : null;
    if (tenantId) {
      req.headers['x-organization-id'] = tenantId;
    }
    return req;
  });

  instance.interceptors.response.use(
    (res) => res,
    (err) => {
      if (err?.response?.status === 401) {
        config.onUnauthorized?.();
      }
      const msg = err?.response?.data?.message || err?.message || 'Network request failed';
      return Promise.reject(new Error(msg));
    }
  );

  return instance;
}
