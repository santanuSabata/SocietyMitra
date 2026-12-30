import { Request, Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import {
  db,
  saasPlans,
  saasTenants,
  saasPayments,
  emailLogs,
  SaasModules,
} from '../../../src/db';
import { generateTicketCode } from '../services/otpService';
import { HttpError } from '../middleware/errorHandler';

const MODULE_KEYS: (keyof SaasModules)[] = [
  'billing',
  'gatekeeper',
  'car_qr',
  'parking',
  'razorpay',
  'helpdesk',
  'amenities',
  'community',
  'reports',
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
}

export async function getSuperAdminOverview(_req: Request, res: Response) {
  const [plans, tenants, paymentsRows] = await Promise.all([
    db.select().from(saasPlans).orderBy(asc(saasPlans.monthlyPrice)),
    db
      .select({
        id: saasTenants.id,
        name: saasTenants.name,
        slug: saasTenants.slug,
        city: saasTenants.city,
        state: saasTenants.state,
        contactName: saasTenants.contactName,
        contactEmail: saasTenants.contactEmail,
        contactPhone: saasTenants.contactPhone,
        planId: saasTenants.planId,
        planName: saasPlans.name,
        planCode: saasPlans.code,
        status: saasTenants.status,
        flatsLimit: saasTenants.flatsLimit,
        currentFlats: saasTenants.currentFlats,
        monthlyPrice: saasTenants.monthlyPrice,
        modulesJson: saasTenants.modulesJson,
        renewalDate: saasTenants.renewalDate,
        createdAt: saasTenants.createdAt,
      })
      .from(saasTenants)
      .innerJoin(saasPlans, eq(saasTenants.planId, saasPlans.id))
      .orderBy(desc(saasTenants.createdAt)),
    db
      .select({
        id: saasPayments.id,
        receiptNumber: saasPayments.receiptNumber,
        tenantId: saasPayments.tenantId,
        tenantName: saasTenants.name,
        planName: saasPayments.planName,
        billingPeriod: saasPayments.billingPeriod,
        amount: saasPayments.amount,
        method: saasPayments.method,
        transactionRef: saasPayments.transactionRef,
        status: saasPayments.status,
        notes: saasPayments.notes,
        paidAt: saasPayments.paidAt,
      })
      .from(saasPayments)
      .innerJoin(saasTenants, eq(saasPayments.tenantId, saasTenants.id))
      .orderBy(desc(saasPayments.paidAt)),
  ]);

  let activeCount = 0;
  let trialCount = 0;
  let suspendedCount = 0;
  let mrr = 0;
  let totalFlats = 0;

  for (const t of tenants) {
    totalFlats += t.currentFlats;
    if (t.status === 'active') {
      activeCount += 1;
      mrr += Number(t.monthlyPrice);
    } else if (t.status === 'trial') {
      trialCount += 1;
    } else {
      suspendedCount += 1;
    }
  }

  let totalSaasCollected = 0;
  let totalSaasPending = 0;
  for (const p of paymentsRows) {
    if (p.status === 'paid') totalSaasCollected += Number(p.amount);
    else totalSaasPending += Number(p.amount);
  }

  const planDistribution = plans.map((p) => ({
    ...p,
    monthlyPriceNum: Number(p.monthlyPrice),
    tenantCount: tenants.filter((t) => t.planId === p.id).length,
  }));

  res.json({
    kpis: {
      totalSocieties: tenants.length,
      activeSocieties: activeCount,
      trialSocieties: trialCount,
      suspendedSocieties: suspendedCount,
      totalManagedFlats: totalFlats,
      mrr,
      arr: mrr * 12,
      totalSaasCollected,
      totalSaasPending,
    },
    plans,
    planDistribution,
    tenants,
    payments: paymentsRows,
  });
}

export async function createTenant(req: Request, res: Response) {
  const name = String(req.body?.name || '').trim();
  const city = String(req.body?.city || '').trim();
  const state = String(req.body?.state || 'Maharashtra').trim();
  const contactName = String(req.body?.contactName || '').trim();
  const contactEmail = String(req.body?.contactEmail || '').trim();
  const contactPhone = String(req.body?.contactPhone || '').trim();
  const planId = Number(req.body?.planId);
  const currentFlats = Number(req.body?.currentFlats || 0);
  const status = (['active', 'trial', 'suspended'].includes(req.body?.status)
    ? req.body.status
    : 'trial') as 'active' | 'trial' | 'suspended';

  if (!name || !city || !contactName || !contactEmail || !contactPhone || !planId) {
    throw new HttpError(400, 'Please fill in all required society & contact fields.');
  }

  const [plan] = await db.select().from(saasPlans).where(eq(saasPlans.id, planId));
  if (!plan) throw new HttpError(404, 'Selected SaaS plan not found.');

  const slug = `${slugify(name)}-${Date.now().toString(36).slice(-4)}`;
  const renewalDate =
    typeof req.body?.renewalDate === 'string' && req.body.renewalDate
      ? req.body.renewalDate
      : new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];

  const [created] = await db
    .insert(saasTenants)
    .values({
      name,
      slug,
      city,
      state,
      contactName,
      contactEmail,
      contactPhone,
      planId: plan.id,
      status,
      flatsLimit: Number(req.body?.flatsLimit || plan.maxFlats),
      currentFlats: Math.max(0, currentFlats),
      monthlyPrice:
        req.body?.monthlyPrice !== undefined && req.body?.monthlyPrice !== ''
          ? Number(req.body.monthlyPrice).toFixed(2)
          : plan.monthlyPrice,
      modulesJson: plan.defaultModulesJson,
      renewalDate,
    })
    .returning();

  res.status(201).json({ tenant: created });
}

export async function updateTenant(req: Request, res: Response) {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(saasTenants).where(eq(saasTenants.id, id));
  if (!existing) throw new HttpError(404, 'Society tenant not found.');

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  for (const field of ['name', 'city', 'state', 'contactName', 'contactEmail', 'contactPhone'] as const) {
    if (typeof req.body?.[field] === 'string' && req.body[field].trim()) {
      updates[field] = req.body[field].trim();
    }
  }

  if (req.body?.currentFlats !== undefined) {
    updates.currentFlats = Math.max(0, Number(req.body.currentFlats));
  }
  if (req.body?.flatsLimit !== undefined) {
    updates.flatsLimit = Math.max(1, Number(req.body.flatsLimit));
  }
  if (req.body?.monthlyPrice !== undefined && req.body?.monthlyPrice !== '') {
    updates.monthlyPrice = Math.max(0, Number(req.body.monthlyPrice)).toFixed(2);
  }

  if (req.body?.status && ['active', 'trial', 'suspended'].includes(req.body.status)) {
    updates.status = req.body.status;
  }

  if (req.body?.planId) {
    const [plan] = await db
      .select()
      .from(saasPlans)
      .where(eq(saasPlans.id, Number(req.body.planId)));
    if (!plan) throw new HttpError(404, 'Plan not found.');
    updates.planId = plan.id;
    if (req.body?.monthlyPrice === undefined) updates.monthlyPrice = plan.monthlyPrice;
    if (req.body?.flatsLimit === undefined) updates.flatsLimit = plan.maxFlats;
    if (req.body?.applyPlanModules) {
      updates.modulesJson = plan.defaultModulesJson;
    }
  }

  if (req.body?.modules && typeof req.body.modules === 'object') {
    const nextModules: SaasModules = { ...existing.modulesJson };
    for (const key of MODULE_KEYS) {
      if (typeof req.body.modules[key] === 'boolean') {
        nextModules[key] = req.body.modules[key];
      }
    }
    updates.modulesJson = nextModules;
  }

  if (req.body?.renewalDate && typeof req.body.renewalDate === 'string') {
    updates.renewalDate = req.body.renewalDate;
  }

  const [updated] = await db
    .update(saasTenants)
    .set(updates)
    .where(eq(saasTenants.id, id))
    .returning();

  res.json({ tenant: updated });
}

export async function deleteTenant(req: Request, res: Response) {
  const id = Number(req.params.id);
  await db.delete(saasTenants).where(eq(saasTenants.id, id));
  res.json({ deleted: true });
}

// ---- SaaS Subscription Payments ----
export async function listSaasPayments(_req: Request, res: Response) {
  const rows = await db
    .select({
      id: saasPayments.id,
      receiptNumber: saasPayments.receiptNumber,
      tenantId: saasPayments.tenantId,
      tenantName: saasTenants.name,
      planName: saasPayments.planName,
      billingPeriod: saasPayments.billingPeriod,
      amount: saasPayments.amount,
      method: saasPayments.method,
      transactionRef: saasPayments.transactionRef,
      status: saasPayments.status,
      notes: saasPayments.notes,
      paidAt: saasPayments.paidAt,
    })
    .from(saasPayments)
    .innerJoin(saasTenants, eq(saasPayments.tenantId, saasTenants.id))
    .orderBy(desc(saasPayments.paidAt));
  res.json({ payments: rows });
}

export async function createSaasPayment(req: Request, res: Response) {
  const tenantId = Number(req.body?.tenantId);
  const amount = Number(req.body?.amount);
  const billingPeriod = String(req.body?.billingPeriod || '').trim() || new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const method = (['upi', 'card', 'netbanking', 'cash', 'cheque'].includes(req.body?.method)
    ? req.body.method
    : 'upi') as 'upi' | 'card' | 'netbanking' | 'cash' | 'cheque';
  const status = (['paid', 'pending', 'overdue', 'partial'].includes(req.body?.status)
    ? req.body.status
    : 'paid') as 'paid' | 'pending' | 'overdue' | 'partial';

  if (!tenantId || !Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Please select a society and enter a valid positive amount.');
  }

  const [tenant] = await db
    .select({
      id: saasTenants.id,
      planName: saasPlans.name,
    })
    .from(saasTenants)
    .innerJoin(saasPlans, eq(saasTenants.planId, saasPlans.id))
    .where(eq(saasTenants.id, tenantId));
  if (!tenant) throw new HttpError(404, 'Society tenant not found.');

  const receiptNumber = generateTicketCode('SAAS');
  const [created] = await db
    .insert(saasPayments)
    .values({
      receiptNumber,
      tenantId,
      planName: String(req.body?.planName || tenant.planName),
      billingPeriod,
      amount: amount.toFixed(2),
      method,
      transactionRef: req.body?.transactionRef ? String(req.body.transactionRef).trim() : `TXN-${Date.now()}`,
      status,
      notes: req.body?.notes ? String(req.body.notes).trim() : null,
      paidAt: new Date(),
    })
    .returning();

  // If paid, optionally mark suspended/trial society as active
  if (status === 'paid' && req.body?.activateTenant) {
    await db
      .update(saasTenants)
      .set({ status: 'active', updatedAt: new Date() })
      .where(eq(saasTenants.id, tenantId));
  }

  res.status(201).json({ payment: created });
}

export async function updateSaasPayment(req: Request, res: Response) {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!['paid', 'pending', 'overdue', 'partial'].includes(status)) {
    throw new HttpError(400, 'Invalid payment status.');
  }
  const [updated] = await db
    .update(saasPayments)
    .set({
      status,
      ...(status === 'paid' ? { paidAt: new Date() } : {}),
    })
    .where(eq(saasPayments.id, id))
    .returning();
  if (!updated) throw new HttpError(404, 'Payment record not found.');
  res.json({ payment: updated });
}

export async function deleteSaasPayment(req: Request, res: Response) {
  const id = Number(req.params.id);
  await db.delete(saasPayments).where(eq(saasPayments.id, id));
  res.json({ deleted: true });
}

// ---- SaaS Plan CRUD & Active/Deactivate ----
export async function createSaasPlan(req: Request, res: Response) {
  const name = String(req.body?.name || '').trim();
  const rawCode = String(req.body?.code || name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24);
  const description = String(req.body?.description || '').trim();
  const monthlyPrice = Number(req.body?.monthlyPrice);
  const maxFlats = Number(req.body?.maxFlats);
  const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : true;

  if (!name || !rawCode || !Number.isFinite(monthlyPrice) || monthlyPrice < 0 || !maxFlats || maxFlats < 1) {
    throw new HttpError(400, 'Please enter valid plan name, price, and max flats limit.');
  }

  const defaultModules: SaasModules = {
    billing: true,
    gatekeeper: true,
    car_qr: false,
    parking: true,
    razorpay: false,
    helpdesk: true,
    amenities: false,
    community: true,
    reports: false,
  };
  if (req.body?.defaultModules && typeof req.body.defaultModules === 'object') {
    for (const key of MODULE_KEYS) {
      if (typeof req.body.defaultModules[key] === 'boolean') {
        defaultModules[key] = req.body.defaultModules[key];
      }
    }
  }

  const [created] = await db
    .insert(saasPlans)
    .values({
      code: rawCode,
      name,
      description: description || `${name} subscription plan for housing societies.`,
      monthlyPrice: monthlyPrice.toFixed(2),
      maxFlats,
      defaultModulesJson: defaultModules,
      isActive,
    })
    .returning();

  res.status(201).json({ plan: created });
}

export async function updateSaasPlan(req: Request, res: Response) {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(saasPlans).where(eq(saasPlans.id, id));
  if (!existing) throw new HttpError(404, 'SaaS plan not found.');

  const updates: Record<string, unknown> = {};
  if (typeof req.body?.name === 'string' && req.body.name.trim()) updates.name = req.body.name.trim();
  if (typeof req.body?.description === 'string') updates.description = req.body.description.trim();
  if (req.body?.monthlyPrice !== undefined) {
    updates.monthlyPrice = Math.max(0, Number(req.body.monthlyPrice)).toFixed(2);
  }
  if (req.body?.maxFlats !== undefined) {
    updates.maxFlats = Math.max(1, Number(req.body.maxFlats));
  }
  if (typeof req.body?.isActive === 'boolean') {
    updates.isActive = req.body.isActive;
  }
  if (req.body?.defaultModules && typeof req.body.defaultModules === 'object') {
    const nextModules: SaasModules = { ...existing.defaultModulesJson };
    for (const key of MODULE_KEYS) {
      if (typeof req.body.defaultModules[key] === 'boolean') {
        nextModules[key] = req.body.defaultModules[key];
      }
    }
    updates.defaultModulesJson = nextModules;
  }

  const [updated] = await db
    .update(saasPlans)
    .set(updates)
    .where(eq(saasPlans.id, id))
    .returning();
  res.json({ plan: updated });
}

export async function deleteSaasPlan(req: Request, res: Response) {
  const id = Number(req.params.id);
  const assigned = await db
    .select({ id: saasTenants.id })
    .from(saasTenants)
    .where(eq(saasTenants.planId, id));

  if (assigned.length > 0) {
    throw new HttpError(
      409,
      `Cannot delete this plan while ${assigned.length} society(ies) are subscribed to it. Move them to another plan or deactivate this plan instead.`
    );
  }

  await db.delete(saasPlans).where(eq(saasPlans.id, id));
  res.json({ deleted: true });
}

export async function listEmailNotifications(_req: Request, res: Response) {
  const rows = await db
    .select()
    .from(emailLogs)
    .orderBy(desc(emailLogs.createdAt))
    .limit(50);
  res.json({ emails: rows });
}
