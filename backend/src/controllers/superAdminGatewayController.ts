import crypto from 'crypto';
import { Request, Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import {
  db,
  paymentSettings,
  saasPlans,
  saasTenants,
  saasPayments,
} from '../../../src/db';
import {
  getRazorpayPublicConfig,
  getStoredPaymentSettingsRow,
  resolveRazorpayConfig,
  createRazorpayOrder,
  signDemoPayment,
  verifyRazorpaySignature,
  maskSecret,
} from '../services/razorpayService';
import { generateTicketCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

const PROVIDER = 'saas_razorpay' as const;

// ==================== SUPER ADMIN GATEWAY SETTINGS ====================

export async function getSuperAdminGatewaySettings(_req: Request, res: Response) {
  const row = await getStoredPaymentSettingsRow(PROVIDER);
  const resolved = await resolveRazorpayConfig(PROVIDER);
  res.json({
    settings: {
      isEnabled: resolved.isEnabled,
      mode: row?.mode || (resolved.keyId.startsWith('rzp_live_') ? 'live' : 'test'),
      activeGatewayMode: resolved.mode,
      source: resolved.source,
      keyId: row?.keyId || '',
      hasKeySecret: Boolean(row?.keySecret),
      keySecretMasked: row?.keySecret ? maskSecret(row.keySecret) : '',
      hasWebhookSecret: Boolean(row?.webhookSecret),
      webhookSecretMasked: row?.webhookSecret ? maskSecret(row.webhookSecret) : '',
      displayName: resolved.displayName,
      currency: resolved.currency,
      themeColor: resolved.themeColor,
      updatedAt: row?.updatedAt || null,
    },
  });
}

export async function updateSuperAdminGatewaySettings(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const existing = await getStoredPaymentSettingsRow(PROVIDER);

  const isEnabled =
    typeof req.body?.isEnabled === 'boolean' ? req.body.isEnabled : existing?.isEnabled ?? true;
  const mode = req.body?.mode === 'live' ? 'live' : 'test';
  const keyId =
    typeof req.body?.keyId === 'string' ? req.body.keyId.trim() : existing?.keyId ?? '';
  const rawSecret =
    typeof req.body?.keySecret === 'string' ? req.body.keySecret.trim() : '';
  const rawWebhook =
    typeof req.body?.webhookSecret === 'string' ? req.body.webhookSecret.trim() : '';
  const clearKeys = Boolean(req.body?.clearKeys);

  if (keyId && !clearKeys && !keyId.startsWith('rzp_test_') && !keyId.startsWith('rzp_live_')) {
    throw new HttpError(400, 'Razorpay Key ID must start with "rzp_test_" or "rzp_live_".');
  }

  const displayName =
    typeof req.body?.displayName === 'string' && req.body.displayName.trim()
      ? req.body.displayName.trim().slice(0, 120)
      : existing?.displayName || 'SocietyMitra SaaS Platform';
  const currency =
    typeof req.body?.currency === 'string' && req.body.currency.trim()
      ? req.body.currency.trim().toUpperCase().slice(0, 8)
      : existing?.currency || 'INR';
  const themeColor =
    typeof req.body?.themeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.themeColor.trim())
      ? req.body.themeColor.trim()
      : existing?.themeColor || '#4f46e5';

  const nextKeyId = clearKeys ? '' : keyId;
  const nextKeySecret = clearKeys ? '' : rawSecret || existing?.keySecret || '';
  const nextWebhookSecret = clearKeys ? '' : rawWebhook || existing?.webhookSecret || '';

  if (existing) {
    await db
      .update(paymentSettings)
      .set({
        isEnabled,
        mode,
        keyId: nextKeyId,
        keySecret: nextKeySecret,
        webhookSecret: nextWebhookSecret,
        displayName,
        currency,
        themeColor,
        updatedByUserId: req.user.id,
        updatedAt: new Date(),
      })
      .where(eq(paymentSettings.id, existing.id));
  } else {
    await db.insert(paymentSettings).values({
      provider: PROVIDER,
      isEnabled,
      mode,
      keyId: nextKeyId,
      keySecret: nextKeySecret,
      webhookSecret: nextWebhookSecret,
      displayName,
      currency,
      themeColor,
      updatedByUserId: req.user.id,
    });
  }

  const resolved = await resolveRazorpayConfig(PROVIDER);
  res.json({
    saved: true,
    settings: {
      isEnabled: resolved.isEnabled,
      mode,
      activeGatewayMode: resolved.mode,
      source: resolved.source,
      keyId: nextKeyId,
      hasKeySecret: Boolean(nextKeySecret),
      keySecretMasked: maskSecret(nextKeySecret),
      hasWebhookSecret: Boolean(nextWebhookSecret),
      webhookSecretMasked: maskSecret(nextWebhookSecret),
      displayName: resolved.displayName,
      currency: resolved.currency,
      themeColor: resolved.themeColor,
    },
  });
}

// ==================== RWA / USER SAAS SUBSCRIPTION CHECKOUT ====================

async function findTenantForUser(userEmail: string, tenantIdParam?: number) {
  if (tenantIdParam) {
    const [t] = await db
      .select()
      .from(saasTenants)
      .where(eq(saasTenants.id, tenantIdParam));
    if (t) return t;
  }
  const [byEmail] = await db
    .select()
    .from(saasTenants)
    .where(eq(saasTenants.contactEmail, userEmail.toLowerCase()));
  if (byEmail) return byEmail;

  // Fallback to first active/primary society (demo convenience)
  const [first] = await db.select().from(saasTenants).orderBy(asc(saasTenants.id)).limit(1);
  return first || null;
}

export async function getSaasBillingOverview(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const [gateway, plans, tenant] = await Promise.all([
    getRazorpayPublicConfig(PROVIDER),
    db
      .select()
      .from(saasPlans)
      .where(eq(saasPlans.isActive, true))
      .orderBy(asc(saasPlans.monthlyPrice)),
    findTenantForUser(req.user.email),
  ]);

  let currentPlan = null;
  let paymentHistory: (typeof saasPayments.$inferSelect)[] = [];
  if (tenant) {
    const [p] = await db.select().from(saasPlans).where(eq(saasPlans.id, tenant.planId));
    currentPlan = p || null;
    paymentHistory = await db
      .select()
      .from(saasPayments)
      .where(eq(saasPayments.tenantId, tenant.id))
      .orderBy(desc(saasPayments.paidAt));
  }

  res.json({
    gateway,
    tenant,
    currentPlan,
    plans,
    paymentHistory,
  });
}

export async function createSaasCheckoutOrder(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const planId = Number(req.body?.planId);
  const tenantIdParam = req.body?.tenantId ? Number(req.body.tenantId) : undefined;
  const billingMonths = Math.max(1, Math.min(12, Number(req.body?.billingMonths || 1)));

  const [plan] = await db.select().from(saasPlans).where(eq(saasPlans.id, planId));
  if (!plan || !plan.isActive) {
    throw new HttpError(404, 'Selected SaaS plan is not available.');
  }

  const tenant = await findTenantForUser(req.user.email, tenantIdParam);
  if (!tenant) throw new HttpError(404, 'No society account found to subscribe.');

  const amountRupees = Number((Number(plan.monthlyPrice) * billingMonths).toFixed(2));
  const receipt = generateTicketCode('SAAS');

  const order = await createRazorpayOrder({
    provider: PROVIDER,
    amountInRupees: amountRupees,
    receipt,
    notes: {
      tenantId: String(tenant.id),
      tenantName: tenant.name,
      planId: String(plan.id),
      planName: plan.name,
      billingMonths: String(billingMonths),
    },
  });

  const demoPaymentId =
    order.mode === 'demo' ? `pay_saas_demo_${crypto.randomBytes(6).toString('hex')}` : undefined;
  const demoSignature =
    order.mode === 'demo' && demoPaymentId
      ? signDemoPayment(order.orderId, demoPaymentId)
      : undefined;

  res.status(201).json({
    order,
    tenant: { id: tenant.id, name: tenant.name },
    plan: {
      id: plan.id,
      name: plan.name,
      amountRupees,
      billingMonths,
    },
    prefill: {
      name: req.user.name,
      email: req.user.email,
      contact: req.user.phone,
    },
    ...(order.mode === 'demo' ? { demoPaymentId, demoSignature } : {}),
  });
}

export async function verifySaasCheckoutPayment(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const tenantId = Number(req.body?.tenantId);
  const planId = Number(req.body?.planId);
  const billingMonths = Math.max(1, Math.min(12, Number(req.body?.billingMonths || 1)));
  const orderId = String(req.body?.razorpay_order_id || '').trim();
  const paymentId = String(req.body?.razorpay_payment_id || '').trim();
  const signature = String(req.body?.razorpay_signature || '').trim();
  const rawMethod = String(req.body?.method || 'upi').toLowerCase();
  const method = (['upi', 'card', 'netbanking'].includes(rawMethod)
    ? rawMethod
    : 'upi') as 'upi' | 'card' | 'netbanking';

  if (!tenantId || !planId || !orderId || !paymentId || !signature) {
    throw new HttpError(400, 'Missing Razorpay verification fields.');
  }

  const isDemoOrder = orderId.startsWith('order_saas_demo_');
  const valid = await verifyRazorpaySignature({
    provider: PROVIDER,
    orderId,
    paymentId,
    signature,
    isDemoOrder,
  });
  if (!valid) {
    throw new HttpError(400, 'Super Admin Razorpay payment signature verification failed.');
  }

  const [tenant] = await db.select().from(saasTenants).where(eq(saasTenants.id, tenantId));
  const [plan] = await db.select().from(saasPlans).where(eq(saasPlans.id, planId));
  if (!tenant || !plan) {
    throw new HttpError(404, 'Society or SaaS plan not found.');
  }

  const amountRupees = Number((Number(plan.monthlyPrice) * billingMonths).toFixed(2));
  const billingPeriod =
    billingMonths === 1
      ? new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
      : `${billingMonths} months from ${new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`;

  const receiptNumber = generateTicketCode('SAAS');
  const [payment] = await db
    .insert(saasPayments)
    .values({
      receiptNumber,
      tenantId: tenant.id,
      planName: plan.name,
      billingPeriod,
      amount: amountRupees.toFixed(2),
      method,
      transactionRef: paymentId,
      status: 'paid',
      notes: isDemoOrder
        ? `Paid to Super Admin Razorpay Sandbox (${orderId})`
        : `Paid to Super Admin Razorpay (${orderId})`,
      paidAt: new Date(),
    })
    .returning();

  // Extend renewal date from max(today, existing renewalDate)
  const baseDate =
    tenant.renewalDate && new Date(tenant.renewalDate) > new Date()
      ? new Date(tenant.renewalDate)
      : new Date();
  baseDate.setDate(baseDate.getDate() + 30 * billingMonths);
  const nextRenewal = baseDate.toISOString().split('T')[0];

  const [updatedTenant] = await db
    .update(saasTenants)
    .set({
      planId: plan.id,
      monthlyPrice: plan.monthlyPrice,
      flatsLimit: Math.max(plan.maxFlats, tenant.currentFlats),
      modulesJson: plan.defaultModulesJson,
      status: 'active',
      renewalDate: nextRenewal,
      updatedAt: new Date(),
    })
    .where(eq(saasTenants.id, tenant.id))
    .returning();

  res.status(201).json({
    verified: true,
    mode: isDemoOrder ? 'demo' : 'live',
    payment,
    tenant: updatedTenant,
    planName: plan.name,
  });
}
