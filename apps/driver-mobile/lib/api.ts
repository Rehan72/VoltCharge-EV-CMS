import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android'
    ? 'http://10.0.2.2:5513/api/v1'
    : 'http://localhost:5513/api/v1');
const TOKEN_KEY = 'voltcharge_access_token';

interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface DriverWallet {
  _id: string;
  balance: number;
  currency: string;
  status: 'Active' | 'Frozen';
  driverId?: { _id: string; name: string; driverCode: string };
}

export interface WalletTopUpOrder {
  paymentId: string;
  orderId: string;
  keyId: string;
  amount: string;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; email: string; contact: string };
}

export async function getAccessToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function clearAccessToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    token?: string;
  } = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method || 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    });
  } catch {
    throw new Error('Could not reach VoltCharge API. Check the API URL and network connection.');
  }

  const responseText = await response.text();
  let payload: ApiEnvelope<T>;
  try {
    payload = JSON.parse(responseText) as ApiEnvelope<T>;
  } catch {
    throw new Error('VoltCharge API returned an invalid response.');
  }
  if (!response.ok || !payload.success) {
    throw new Error(payload.message || `Request failed with status ${response.status}.`);
  }
  return payload.data;
}

export async function loginDriver(email: string, password: string) {
  const result = await request<{
    token: string;
    user: { role: string; driverId?: string | null };
  }>('/auth/login', { method: 'POST', body: { email, password } });
  if (result.user.role !== 'Driver' || !result.user.driverId) {
    throw new Error('Sign in with a driver account linked to a driver profile.');
  }
  await SecureStore.setItemAsync(TOKEN_KEY, result.token);
}

export function getDriverWallets(token: string) {
  return request<DriverWallet[]>('/wallets', { token });
}

export function createWalletTopUpOrder(
  token: string,
  walletId: string,
  amount: number
) {
  return request<WalletTopUpOrder>(`/wallets/${walletId}/top-up/orders`, {
    method: 'POST',
    token,
    body: { amount },
  });
}

export function verifyWalletTopUp(
  token: string,
  walletId: string,
  payload: {
    paymentId: string;
    orderId: string;
    razorpayPaymentId: string;
    signature: string;
  }
) {
  return request<{ status: string; balance?: number }>(
    `/wallets/${walletId}/top-up/verify`,
    { method: 'POST', token, body: payload }
  );
}

export function getWalletTopUpStatus(
  token: string,
  walletId: string,
  paymentId: string
) {
  return request<{ status: string; wallet?: { balance: number; currency: string } }>(
    `/wallets/${walletId}/top-up/${paymentId}`,
    { token }
  );
}
