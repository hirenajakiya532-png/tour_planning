import crypto from 'node:crypto';
import { env, isRazorpayLive } from '../config/env.js';
import { hmacSha256, timingSafeEqualHex, generateCode } from '../utils/crypto.js';

const SANDBOX_SECRET = env.SESSION_SECRET + ':sandbox_rzp';

export function getPaymentConfig() {
  return {
    provider: 'RAZORPAY',
    mode: isRazorpayLive ? 'live' : 'sandbox',
    keyId: isRazorpayLive ? env.RAZORPAY_KEY_ID : 'rzp_sandbox_dev_only',
    supportedMethods: ['UPI', 'CARD', 'NETBANKING'],
    notice: isRazorpayLive
      ? 'Live Razorpay payments enabled.'
      : 'Razorpay credentials not configured. Running in Sandbox Development Mode — no real money is charged.',
  };
}

export async function createProviderOrder(params: {
  amountPaise: number;
  currency?: string;
  receipt: string;
}): Promise<{ orderId: string; mode: 'live' | 'sandbox'; keyId: string }> {
  const currency = params.currency || 'INR';

  if (isRazorpayLive) {
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: params.amountPaise,
        currency,
        receipt: params.receipt,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Razorpay order creation failed: ${errText}`);
    }
    const data = (await resp.json()) as { id: string };
    return { orderId: data.id, mode: 'live', keyId: env.RAZORPAY_KEY_ID };
  }

  // Clearly labeled SANDBOX order for local dev/testing
  const orderId = `order_sbx_${generateCode('TFY').replace('TFY-', '')}_${crypto.randomBytes(3).toString('hex')}`;
  return { orderId, mode: 'sandbox', keyId: 'rzp_sandbox_dev_only' };
}

export function generateSandboxSignature(orderId: string, paymentId: string): string {
  return hmacSha256(`${orderId}|${paymentId}`, SANDBOX_SECRET);
}

export function verifyPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  mode: 'live' | 'sandbox';
}): boolean {
  const secret = params.mode === 'live' ? env.RAZORPAY_KEY_SECRET : SANDBOX_SECRET;
  const expected = hmacSha256(`${params.orderId}|${params.paymentId}`, secret);
  return timingSafeEqualHex(params.signature, expected);
}

export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = env.RAZORPAY_WEBHOOK_SECRET || SANDBOX_SECRET;
  const expected = hmacSha256(rawBody, secret);
  return timingSafeEqualHex(signature, expected);
}
