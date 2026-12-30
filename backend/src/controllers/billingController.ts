import { Request, Response } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { db, maintenanceInvoices, payments, societyExpenses, units } from '../../../src/db';
import {
  generateInvoicesSchema,
  recordPaymentSchema,
  createExpenseSchema,
} from '../../../src/types';
import { generateMonthlyInvoices } from '../services/billingService';
import { generateTicketCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

export async function listInvoices(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: maintenanceInvoices.id,
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      unitId: maintenanceInvoices.unitId,
      flatNumber: units.flatNumber,
      areaSqft: units.areaSqft,
      billingMonth: maintenanceInvoices.billingMonth,
      billingYear: maintenanceInvoices.billingYear,
      baseAmount: maintenanceInvoices.baseAmount,
      areaCharge: maintenanceInvoices.areaCharge,
      waterCharge: maintenanceInvoices.waterCharge,
      parkingCharge: maintenanceInvoices.parkingCharge,
      sinkingFund: maintenanceInvoices.sinkingFund,
      latePenalty: maintenanceInvoices.latePenalty,
      totalAmount: maintenanceInvoices.totalAmount,
      dueDate: maintenanceInvoices.dueDate,
      status: maintenanceInvoices.status,
      generatedAt: maintenanceInvoices.generatedAt,
    })
    .from(maintenanceInvoices)
    .innerJoin(units, eq(maintenanceInvoices.unitId, units.id));

  const rows =
    req.user?.role === 'resident' && req.user.unitId
      ? await baseQuery
          .where(eq(maintenanceInvoices.unitId, req.user.unitId))
          .orderBy(desc(maintenanceInvoices.billingYear), desc(maintenanceInvoices.billingMonth))
      : await baseQuery.orderBy(
          desc(maintenanceInvoices.billingYear),
          desc(maintenanceInvoices.billingMonth),
          units.flatNumber
        );

  res.json({ invoices: rows });
}

export async function generateInvoices(req: Request, res: Response) {
  const parsed = generateInvoicesSchema.parse(req.body);
  const result = await generateMonthlyInvoices(parsed);
  res.status(201).json(result);
}

export async function recordPayment(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const parsed = recordPaymentSchema.parse(req.body);

  const [invoice] = await db
    .select()
    .from(maintenanceInvoices)
    .where(eq(maintenanceInvoices.id, parsed.invoiceId));
  if (!invoice) throw new HttpError(404, 'Invoice not found');

  if (req.user.role === 'resident' && invoice.unitId !== req.user.unitId) {
    throw new HttpError(403, 'You can only pay invoices for your own flat.');
  }

  const receiptNumber = generateTicketCode('RCP');
  const [payment] = await db
    .insert(payments)
    .values({
      receiptNumber,
      invoiceId: invoice.id,
      unitId: invoice.unitId,
      amount: parsed.amount.toFixed(2),
      method: parsed.method,
      transactionRef: parsed.transactionRef || `REF-${Date.now()}`,
      paidByUserId: req.user.id,
      notes: parsed.notes || 'Maintenance bill payment',
    })
    .returning();

  const [{ totalPaid }] = await db
    .select({ totalPaid: sql<string>`COALESCE(SUM(${payments.amount}), 0)` })
    .from(payments)
    .where(eq(payments.invoiceId, invoice.id));

  const newStatus =
    Number(totalPaid) >= Number(invoice.totalAmount) - 0.01 ? 'paid' : 'partial';

  await db
    .update(maintenanceInvoices)
    .set({ status: newStatus })
    .where(eq(maintenanceInvoices.id, invoice.id));

  res.status(201).json({ payment, invoiceStatus: newStatus, totalPaid: Number(totalPaid) });
}

export async function listPayments(req: AuthRequest, res: Response) {
  const baseQuery = db
    .select({
      id: payments.id,
      receiptNumber: payments.receiptNumber,
      invoiceId: payments.invoiceId,
      invoiceNumber: maintenanceInvoices.invoiceNumber,
      unitId: payments.unitId,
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
      ? await baseQuery.where(eq(payments.unitId, req.user.unitId)).orderBy(desc(payments.paidAt))
      : await baseQuery.orderBy(desc(payments.paidAt));

  res.json({ payments: rows });
}

export async function listExpenses(_req: Request, res: Response) {
  const rows = await db
    .select()
    .from(societyExpenses)
    .orderBy(desc(societyExpenses.expenseDate), desc(societyExpenses.createdAt));
  res.json({ expenses: rows });
}

export async function createExpense(req: AuthRequest, res: Response) {
  const parsed = createExpenseSchema.parse(req.body);
  const voucherNumber = generateTicketCode('EXP');
  const [created] = await db
    .insert(societyExpenses)
    .values({
      ...parsed,
      voucherNumber,
      amount: parsed.amount.toFixed(2),
      recordedByUserId: req.user?.id ?? null,
    })
    .returning();
  res.status(201).json({ expense: created });
}

export async function getAccountingSummary(_req: Request, res: Response) {
  const [[incomeRow], [expenseRow], expenseByCategory, invoiceByStatus] = await Promise.all([
    db.select({ total: sql<string>`COALESCE(SUM(${payments.amount}), 0)` }).from(payments),
    db
      .select({ total: sql<string>`COALESCE(SUM(${societyExpenses.amount}), 0)` })
      .from(societyExpenses),
    db
      .select({
        category: societyExpenses.category,
        total: sql<string>`COALESCE(SUM(${societyExpenses.amount}), 0)`,
      })
      .from(societyExpenses)
      .groupBy(societyExpenses.category),
    db
      .select({
        status: maintenanceInvoices.status,
        total: sql<string>`COALESCE(SUM(${maintenanceInvoices.totalAmount}), 0)`,
      })
      .from(maintenanceInvoices)
      .groupBy(maintenanceInvoices.status),
  ]);

  const totalIncome = Number(incomeRow.total);
  const totalExpenses = Number(expenseRow.total);

  res.json({
    totalIncome,
    totalExpenses,
    netBalance: totalIncome - totalExpenses,
    expenseByCategory: expenseByCategory.map((e) => ({
      category: e.category,
      total: Number(e.total),
    })),
    invoiceByStatus: invoiceByStatus.map((i) => ({
      status: i.status,
      total: Number(i.total),
    })),
  });
}
