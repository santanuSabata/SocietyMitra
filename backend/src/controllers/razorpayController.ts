import crypto from 'crypto';
import { Request, Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db, maintenanceInvoices, payments, paymentSettings, units } from '../../../src/db';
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

export async function getConfig(_req: Request, res: Response) {
  res.json(await getRazorpayPublicConfig());
}

export async function getAdminSettings(_req: Request, res: Response) {
  const row = await getStoredPaymentSettingsRow();
  const resolved = await resolveRazorpayConfig();
  res.json({
    settings: {
      isEnabled: resolved.isEnabled,
      mode: row?.mode || (resolved.keyId.startsWith('rzp_live_') ? 'live' : 'test'),
      activeGatewayMode: resolved.mode,
      source: resolved.source,
      keyId: row?.keyId || (resolved.source === 'env' ? resolved.keyId : ''),
      hasKeySecret: Boolean(row?.keySecret || (resolved.source === 'env' && resolved.keySecret)),
      keySecretMasked: row?.keySecret ? maskSecret(row.keySecret) : '',
      hasWebhookSecret: Boolean(
        row?.webhookSecret || (resolved.source === 'env' && resolved.webhookSecret)
      ),
      webhookSecretMasked: row?.webhookSecret ? maskSecret(row.webhookSecret) : '',
      displayName: resolved.displayName,
      currency: resolved.currency,
      themeColor: resolved.themeColor,
      updatedAt: row?.updatedAt || null,
    },
  });
}

export async function updateAdminSettings(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const existing = await getStoredPaymentSettingsRow();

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
      : existing?.displayName || 'Greenfield Heights CHS';
  const currency =
    typeof req.body?.currency === 'string' && req.body.currency.trim()
      ? req.body.currency.trim().toUpperCase().slice(0, 8)
      : existing?.currency || 'INR';
  const themeColor =
    typeof req.body?.themeColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.themeColor.trim())
      ? req.body.themeColor.trim()
      : existing?.themeColor || '#059669';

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
      provider: 'razorpay',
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

  const resolved = await resolveRazorpayConfig();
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

export async function createOrder(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const invoiceId = Number(req.body?.invoiceId);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    throw new HttpError(400, 'Please provide a valid invoiceId.');
  }

  const [invoice] = await db
    .select({
      id: maintenanceInvoices.id,
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      unitId: maintenanceInvoices.unitId,
      flatNumber: units.flatNumber,
      totalAmount: maintenanceInvoices.totalAmount,
      status: maintenanceInvoices.status,
    })
    .from(maintenanceInvoices)
    .innerJoin(units, eq(maintenanceInvoices.unitId, units.id))
    .where(eq(maintenanceInvoices.id, invoiceId));

  if (!invoice) throw new HttpError(404, 'Invoice not found.');
  if (req.user.role === 'resident' && invoice.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only pay maintenance bills for your own flat.');
  }
  if (invoice.status === 'paid') {
    throw new HttpError(409, 'This invoice is already paid.');
  }

  const [{ totalPaid }] = await db
    .select({ totalPaid: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id));

  const balanceDue = Number(
    Math.max(0, Number(invoice.totalAmount) - Number(totalPaid)).toFixed(2)
  );
  if (balanceDue <= 0) {
    throw new HttpError(409, 'No balance due remaining on this invoice.');
  }

  const order = await createRazorpayOrder({
    amountInRupees: balanceDue,
    receipt: invoice.invoiceNumber,
    notes: {
      invoiceId: String(invoice.id),
      flatNumber: invoice.flatNumber,
      userEmail: req.user.email,
    },
  });

  // For built-in demo mode, provide a signed demo payment token only when simulating
  const demoPaymentId =
    order.mode === 'demo' ? `pay_demo_${crypto.randomBytes(6).toString('hex')}` : undefined;
  const demoSignature =
    order.mode === 'demo' && demoPaymentId
      ? signDemoPayment(order.orderId, demoPaymentId)
      : undefined;

  res.status(201).json({
    order,
    invoice: {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      flatNumber: invoice.flatNumber,
      amountRupees: balanceDue,
    },
    prefill: {
      name: req.user.name,
      email: req.user.email,
      contact: req.user.phone,
    },
    ...(order.mode === 'demo' ? { demoPaymentId, demoSignature } : {}),
  });
}

export async function verifyAndRecordPayment(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const invoiceId = Number(req.body?.invoiceId);
  const orderId = String(req.body?.razorpay_order_id || '').trim();
  const paymentId = String(req.body?.razorpay_payment_id || '').trim();
  const signature = String(req.body?.razorpay_signature || '').trim();
  const rawMethod = String(req.body?.method || 'upi').toLowerCase();
  const method = (['upi', 'card', 'netbanking'].includes(rawMethod)
    ? rawMethod
    : 'upi') as 'upi' | 'card' | 'netbanking';

  if (!invoiceId || !orderId || !paymentId || !signature) {
    throw new HttpError(400, 'Missing Razorpay payment verification fields.');
  }

  const isDemoOrder = orderId.startsWith('order_demo_');
  const isValid = await verifyRazorpaySignature({
    orderId,
    paymentId,
    signature,
    isDemoOrder,
  });

  if (!isValid) {
    throw new HttpError(400, 'Razorpay payment signature verification failed.');
  }

  const [invoice] = await db
    .select({
      id: maintenanceInvoices.id,
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      unitId: maintenanceInvoices.unitId,
      flatNumber: units.flatNumber,
      totalAmount: maintenanceInvoices.totalAmount,
    })
    .from(maintenanceInvoices)
    .innerJoin(units, eq(maintenanceInvoices.unitId, units.id))
    .where(eq(maintenanceInvoices.id, invoiceId));

  if (!invoice) throw new HttpError(404, 'Invoice not found.');
  if (req.user.role === 'resident' && invoice.unitId !== req.user.unitId) {
    throw new HttpError(403, 'Unauthorized invoice access.');
  }

  // Prevent duplicate capture recording for the same paymentId
  const duplicate = await db
    .select()
    .from(payments)
    .where(eq(payments.transactionRef, paymentId));
  if (duplicate.length > 0) {
    res.json({
      verified: true,
      duplicate: true,
      payment: duplicate[0],
      invoiceStatus: 'paid',
      flatNumber: invoice.flatNumber,
      invoiceNumber: invoice.invoiceNumber,
    });
    return;
  }

  const [{ totalPaidBefore }] = await db
    .select({ totalPaidBefore: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id));

  const amountToRecord = Number(
    Math.max(0, Number(invoice.totalAmount) - Number(totalPaidBefore)).toFixed(2)
  );
  if (amountToRecord <= 0) {
    throw new HttpError(409, 'Invoice is already fully settled.');
  }

  const receiptNumber = generateTicketCode('RZP');
  const [payment] = await db
    .insert(payments)
    .values({
      receiptNumber,
      invoiceId: invoice.id,
      unitId: invoice.unitId,
      amount: amountToRecord.toFixed(2),
      method,
      transactionRef: paymentId,
      paidByUserId: req.user.id,
      notes: isDemoOrder
        ? `Razorpay Sandbox Demo (${orderId})`
        : `Razorpay Verified (${orderId})`,
    })
    .returning();

  const totalPaidAfter = Number(totalPaidBefore) + amountToRecord;
  const newStatus =
    totalPaidAfter >= Number(invoice.totalAmount) - 0.01 ? 'paid' : 'partial';

  await db
    .update(maintenanceInvoices)
    .set({ status: newStatus })
    .where(eq(maintenanceInvoices.id, invoice.id));

  res.status(201).json({
    verified: true,
    mode: isDemoOrder ? 'demo' : 'live',
    payment,
    invoiceStatus: newStatus,
    invoiceNumber: invoice.invoiceNumber,
    flatNumber: invoice.flatNumber,
    totalPaid: totalPaidAfter,
  });
}

export async function listTransactions(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: payments.id,
      receiptNumber: payments.receiptNumber,
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      flatNumber: units.flatNumber,
      amount: payments.amount,
      method: payments.method,
      transactionRef: payments.transactionRef,
      paidAt: payments.paidAt,
      notes: payments.notes,
    })
    .from(payments)
    .innerJoin(maintenanceInvoices, eq(payments.invoiceId, maintenanceInvoices.id))
    .innerJoin(units, eq(payments.unitId, units.id));

  const rows =
    req.user?.role === 'resident' && req.user.unitId
      ? await baseQuery
          .where(eq(payments.unitId, req.user.unitId))
          .orderBy(desc(payments.paidAt))
          .limit(50)
      : await baseQuery.orderBy(desc(payments.paidAt)).limit(50);

  res.json({ transactions: rows });
}
