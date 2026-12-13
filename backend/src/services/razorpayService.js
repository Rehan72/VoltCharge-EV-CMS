import crypto from 'crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const RAZORPAY_API = 'https://api.razorpay.com/v1';

function requireApiCredentials() {
  if (!env.razorpayKeyId || !env.razorpayKeySecret) {
    throw new ApiError(
      503,
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.'
    );
  }
}

async function razorpayRequest(path, options = {}) {
  requireApiCredentials();
  let response;
  try {
    response = await fetch(`${RAZORPAY_API}${path}`, {
      ...options,
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Basic ${Buffer.from(
          `${env.razorpayKeyId}:${env.razorpayKeySecret}`
        ).toString('base64')}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError(502, 'Unable to reach Razorpay payment services.');
  }

  const responseText = await response.text();
  let data;
  try {
    data = responseText ? JSON.parse(responseText) : {};
  } catch {
    throw new ApiError(502, 'Razorpay returned an invalid response.');
  }

  if (!response.ok) {
    throw new ApiError(
      502,
      data.error?.description || 'Razorpay could not process the payment request.'
    );
  }
  return data;
}

export function createRazorpayOrder({ amount, currency, receipt, notes }) {
  return razorpayRequest('/orders', {
    method: 'POST',
    body: JSON.stringify({ amount, currency, receipt, notes }),
  });
}

export function fetchRazorpayPayment(paymentId) {
  return razorpayRequest(`/payments/${encodeURIComponent(paymentId)}`);
}

function matchesHmac(expected, supplied) {
  if (typeof supplied !== 'string' || !/^[a-f\d]{64}$/i.test(supplied)) return false;
  const expectedBuffer = Buffer.from(expected, 'hex');
  const suppliedBuffer = Buffer.from(supplied, 'hex');
  return expectedBuffer.length === suppliedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

export function verifyRazorpayCheckoutSignature(orderId, paymentId, signature) {
  if (!env.razorpayKeySecret) {
    throw new ApiError(503, 'Razorpay is not configured. Set RAZORPAY_KEY_SECRET.');
  }
  const expected = crypto
    .createHmac('sha256', env.razorpayKeySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return matchesHmac(expected, signature);
}

export function verifyRazorpayWebhookSignature(rawBody, signature) {
  if (!env.razorpayWebhookSecret) {
    throw new ApiError(
      503,
      'Razorpay webhook is not configured. Set RAZORPAY_WEBHOOK_SECRET.'
    );
  }
  if (!Buffer.isBuffer(rawBody)) return false;
  const expected = crypto
    .createHmac('sha256', env.razorpayWebhookSecret)
    .update(rawBody)
    .digest('hex');
  return matchesHmac(expected, signature);
}
