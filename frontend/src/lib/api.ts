import axios, { type InternalAxiosRequestConfig } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let refreshPromise: Promise<string> | null = null;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('voltcharge_token');
  const activeTenantId = localStorage.getItem('voltcharge_tenant_id');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (activeTenantId) {
    config.headers['x-organization-id'] = activeTenantId;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const config = error.config as RetriableRequestConfig | undefined;
    const isAuthRequest = /\/auth\/(login|register|refresh|logout)(\?|$)/.test(config?.url || '');
    if (error?.response?.status === 401 && config && !config._retry && !isAuthRequest) {
      const refreshToken = localStorage.getItem('voltcharge_refresh_token');
      if (refreshToken) {
        config._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${API_BASE_URL}/auth/refresh`, { refreshToken }, { timeout: 15000 })
              .then((response) => {
                const data = response.data.data;
                localStorage.setItem('voltcharge_token', data.token);
                localStorage.setItem('voltcharge_refresh_token', data.refreshToken);
                localStorage.setItem('voltcharge_user', JSON.stringify(data.user));
                return data.token as string;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const token = await refreshPromise;
          config.headers.Authorization = `Bearer ${token}`;
          return api.request(config);
        } catch (refreshError) {
          localStorage.removeItem('voltcharge_token');
          localStorage.removeItem('voltcharge_refresh_token');
          localStorage.removeItem('voltcharge_user');
          const refreshMessage =
            refreshError instanceof Error ? refreshError.message : 'Session refresh failed';
          if (window.location.pathname !== '/login') {
            window.location.assign('/login');
          }
          return Promise.reject(new Error(refreshMessage));
        }
      }
    }

    const message =
      error?.response?.data?.message ||
      error?.message ||
      'An unexpected network error occurred';
    if (error?.response?.status === 401 && !isAuthRequest && window.location.pathname !== '/login') {
      localStorage.removeItem('voltcharge_token');
      localStorage.removeItem('voltcharge_refresh_token');
      localStorage.removeItem('voltcharge_user');
      window.location.assign('/login');
    }
    return Promise.reject(new Error(message));
  }
);
