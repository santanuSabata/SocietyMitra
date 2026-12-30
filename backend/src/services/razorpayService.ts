import crypto from 'crypto';
import Razorpay from 'razorpay';
import { eq } from 'drizzle-orm';
import { db, paymentSettings } from '../../../src/db';
import { env } from '../config/env';

export type RazorpayProvider = 'razorpay' | 'saas_razorpay';

const DEMO_SECRET = env.jwtSecret;
const DEMO_KEY_ID = 'rzp_test_demo_societymitra';

export interface ResolvedRazorpayConfig {
  provider: RazorpayProvider;
  source: 'database' | 'env' | 'demo';
  isEnabled: boolean;
  configured: boolean;
  mode: 'live' | 'demo';
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  displayName: string;
  currency: string;
  themeColor: string;
}

export async function getStoredPaymentSettingsRow(provider: RazorpayProvider = 'razorpay') {
  const [row] = await db
    .select()
    .from(paymentSettings)
    .where(eq(paymentSettings.provider, provider));
  return row || null;
}

export async function resolveRazorpayConfig(
  provider: RazorpayProvider = 'razorpay'
): Promise<ResolvedRazorpayConfig> {
  const row = await getStoredPaymentSettingsRow(provider).catch(() => null);
  const defaultDisplay =
    provider === 'saas_razorpay' ? 'SocietyMitra SaaS Platform' : env.societyName;
  const defaultColor = provider === 'saas_razorpay' ? '#4f46e5' : '#059669';

  if (row && row.keyId.trim() && row.keySecret.trim() && row.keyId.trim().startsWith('rzp_')) {
    return {
      provider,
      source: 'database',
      isEnabled: row.isEnabled,
      configured: true,
      mode: 'live',
      keyId: row.keyId.trim(),
      keySecret: row.keySecret.trim(),
      webhookSecret: row.webhookSecret.trim(),
      displayName: row.displayName || defaultDisplay,
      currency: row.currency || 'INR',
      themeColor: row.themeColor || defaultColor,
    };
  }

  // Only fall back to .env keys for the RWA society gateway unless no DB config exists
  if (
    provider === 'razorpay' &&
    env.razorpayKeyId &&
    env.razorpayKeySecret &&
    env.razorpayKeyId.startsWith('rzp_')
  ) {
    return {
      provider,
      source: 'env',
      isEnabled: row ? row.isEnabled : true,
      configured: true,
      mode: 'live',
      keyId: env.razorpayKeyId,
      keySecret: env.razorpayKeySecret,
      webhookSecret: env.razorpayWebhookSecret,
      displayName: row?.displayName || defaultDisplay,
      currency: row?.currency || 'INR',
      themeColor: row?.themeColor || defaultColor,
    };
  }

  return {
    provider,
    source: 'demo',
    isEnabled: row ? row.isEnabled : true,
    configured: false,
    mode: 'demo',
    keyId: provider === 'saas_razorpay' ? 'rzp_test_demo_saas_platform' : DEMO_KEY_ID,
    keySecret: DEMO_SECRET,
    webhookSecret: '',
    displayName: row?.displayName || defaultDisplay,
    currency: row?.currency || 'INR',
    themeColor: row?.themeColor || defaultColor,
  };
}

export async function getRazorpayPublicConfig(provider: RazorpayProvider = 'razorpay') {
  const cfg = await resolveRazorpayConfig(provider);
  return {
    provider,
    isEnabled: cfg.isEnabled,
    configured: cfg.configured,
    mode: cfg.mode,
    source: cfg.source,
    keyId: cfg.keyId,
    currency: cfg.currency,
    companyName: cfg.displayName,
    themeColor: cfg.themeColor,
  };
}

export async function createRazorpayOrder(input: {
  amountInRupees: number;
  receipt: string;
  notes?: Record<string, string>;
  provider?: RazorpayProvider;
}) {
  const provider = input.provider || 'razorpay';
  const cfg = await resolveRazorpayConfig(provider);
  if (!cfg.isEnabled) {
    throw new Error(
      provider === 'saas_razorpay'
        ? 'Super Admin payment gateway is currently disabled.'
        : 'Razorpay payment gateway is currently disabled by Admin.'
    );
  }
  const amountPaise = Math.max(100, Math.round(input.amountInRupees * 100));

  if (cfg.configured) {
    const instance = new Razorpay({
      key_id: cfg.keyId,
      key_secret: cfg.keySecret,
    });
    const order = await instance.orders.create({
      amount: amountPaise,
      currency: cfg.currency,
      receipt: input.receipt,
      notes: input.notes || {},
    });
    return {
      mode: 'live' as const,
      keyId: cfg.keyId,
      orderId: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      receipt: order.receipt || input.receipt,
      displayName: cfg.displayName,
      themeColor: cfg.themeColor,
    };
  }

  const orderId =
    provider === 'saas_razorpay'
      ? `order_saas_demo_${crypto.randomBytes(6).toString('hex')}`
      : `order_demo_${crypto.randomBytes(6).toString('hex')}`;
  return {
    mode: 'demo' as const,
    keyId: cfg.keyId,
    orderId,
    amount: amountPaise,
    currency: cfg.currency,
    receipt: input.receipt,
    displayName: cfg.displayName,
    themeColor: cfg.themeColor,
  };
}

export function signDemoPayment(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', DEMO_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

export async function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  isDemoOrder?: boolean;
  provider?: RazorpayProvider;
}): Promise<boolean> {
  const cfg = await resolveRazorpayConfig(params.provider || 'razorpay');
  const secret = params.isDemoOrder || !cfg.configured ? DEMO_SECRET : cfg.keySecret;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(params.signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, value.length - 4))}${value.slice(-4)}`;
}
