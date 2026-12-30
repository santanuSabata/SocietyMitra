import { Request, Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import {
  db,
  vendors,
  vendorBills,
  vendorBillItems,
  vendorPayments,
  societyExpenses,
  chartOfAccounts,
  journalEntries,
  journalEntryLines,
} from '../../../src/db';
import { generateTicketCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { recordAuditLog } from '../middleware/auditLogger';
import { HttpError } from '../middleware/errorHandler';

const VALID_EXPENSE_CATEGORIES = new Set([
  'security',
  'housekeeping',
  'lift',
  'electricity',
  'water',
  'repairs',
  'landscaping',
  'admin',
  'other',
]);

const VALID_PAY_METHODS = new Set(['neft', 'rtgs', 'upi', 'cheque', 'cash', 'card']);

function categoryToAccountCode(category: string): string {
  switch (category) {
    case 'security':
      return '5001';
    case 'electricity':
      return '5002';
    case 'housekeeping':
      return '5003';
    case 'lift':
      return '5004';
    default:
      return '5005';
  }
}

function vendorCategoryToExpenseCategory(serviceCategory: string): string {
  const s = serviceCategory.toLowerCase();
  if (s.includes('security')) return 'security';
  if (s.includes('housekeep') || s.includes('clean') || s.includes('waste')) return 'housekeeping';
  if (s.includes('lift') || s.includes('elevator')) return 'lift';
  if (s.includes('electr') || s.includes('power') || s.includes('dg')) return 'electricity';
  if (s.includes('water') || s.includes('plumb')) return 'water';
  if (s.includes('garden') || s.includes('landscape')) return 'landscaping';
  if (s.includes('repair') || s.includes('amc') || s.includes('maint')) return 'repairs';
  if (s.includes('admin') || s.includes('audit') || s.includes('legal')) return 'admin';
  return 'other';
}

async function getAccountIdByCode(code: string): Promise<number | null> {
  const [row] = await db
    .select({ id: chartOfAccounts.id })
    .from(chartOfAccounts)
    .where(eq(chartOfAccounts.code, code));
  return row ? row.id : null;
}

async function postBalancedJournal(params: {
  entryDate: string;
  description: string;
  debitAccountCode: string;
  creditAccountCode: string;
  amount: number;
  memo: string;
  referenceType: string;
  referenceId: number;
  userId?: number | null;
}): Promise<number | null> {
  const debitAccId = await getAccountIdByCode(params.debitAccountCode);
  const creditAccId = await getAccountIdByCode(params.creditAccountCode);
  if (!debitAccId || !creditAccId || params.amount <= 0) return null;

  const entryNumber = generateTicketCode('JV');
  const amtStr = params.amount.toFixed(2);
  const [entry] = await db
    .insert(journalEntries)
    .values({
      entryNumber,
      entryDate: params.entryDate,
      description: params.description,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      createdByUserId: params.userId ?? null,
    })
    .returning();

  await db.insert(journalEntryLines).values([
    {
      journalEntryId: entry.id,
      accountId: debitAccId,
      debit: amtStr,
      credit: '0.00',
      memo: params.memo,
    },
    {
      journalEntryId: entry.id,
      accountId: creditAccId,
      debit: '0.00',
      credit: amtStr,
      memo: params.memo,
    },
  ]);

  return entry.id;
}

async function approveBillInternal(
  bill: typeof vendorBills.$inferSelect,
  vendorName: string,
  userId?: number | null
) {
  if (bill.journalEntryId) return bill;
  const entryDate = bill.billDate || new Date().toISOString().slice(0, 10);
  const jvId = await postBalancedJournal({
    entryDate,
    description: `Vendor Bill Approved: ${bill.billNumber} — ${vendorName}`,
    debitAccountCode: categoryToAccountCode(bill.category),
    creditAccountCode: '2101', // Accounts Payable (Vendors)
    amount: Number(bill.totalAmount),
    memo: bill.description.slice(0, 180),
    referenceType: 'vendor_bill',
    referenceId: bill.id,
    userId,
  });

  const [updated] = await db
    .update(vendorBills)
    .set({
      status: bill.status === 'pending' ? 'approved' : bill.status,
      journalEntryId: jvId,
      approvedByUserId: userId ?? null,
      approvedAt: new Date(),
    })
    .where(eq(vendorBills.id, bill.id))
    .returning();

  return updated;
}

// ==================== SUMMARY ====================

export async function getVendorSummary(_req: Request, res: Response) {
  const [allVendors, allBills, allPayments] = await Promise.all([
    db.select().from(vendors),
    db.select().from(vendorBills),
    db.select().from(vendorPayments),
  ]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const activeBills = allBills.filter((b) => b.status !== 'cancelled');
  const totalBilled = activeBills.reduce((s, b) => s + Number(b.totalAmount), 0);
  const totalPaid = allPayments.reduce((s, p) => s + Number(p.amount), 0);
  const totalOutstanding = activeBills.reduce(
    (s, b) => s + Math.max(0, Number(b.totalAmount) - Number(b.paidAmount)),
    0
  );
  const pendingApprovalCount = activeBills.filter((b) => b.status === 'pending').length;
  const overdueBillsCount = activeBills.filter(
    (b) => b.status !== 'paid' && String(b.dueDate) < todayStr
  ).length;

  res.json({
    totalVendors: allVendors.length,
    activeVendors: allVendors.filter((v) => v.status === 'active').length,
    totalBills: activeBills.length,
    totalBilled: Number(totalBilled.toFixed(2)),
    totalPaid: Number(totalPaid.toFixed(2)),
    totalOutstanding: Number(totalOutstanding.toFixed(2)),
    pendingApprovalCount,
    overdueBillsCount,
    paymentCount: allPayments.length,
  });
}

// ==================== VENDORS MASTER ====================

export async function listVendorsWithStats(_req: Request, res: Response) {
  const [vendorRows, billRows] = await Promise.all([
    db.select().from(vendors).orderBy(asc(vendors.name)),
    db.select().from(vendorBills),
  ]);

  const enriched = vendorRows.map((v) => {
    const myBills = billRows.filter((b) => b.vendorId === v.id && b.status !== 'cancelled');
    const billedTotal = myBills.reduce((s, b) => s + Number(b.totalAmount), 0);
    const paidTotal = myBills.reduce((s, b) => s + Number(b.paidAmount), 0);
    const pendingDue = Math.max(0, billedTotal - paidTotal);
    return {
      ...v,
      billCount: myBills.length,
      billedTotal: Number(billedTotal.toFixed(2)),
      paidTotal: Number(paidTotal.toFixed(2)),
      pendingDue: Number(pendingDue.toFixed(2)),
    };
  });

  res.json({ vendors: enriched });
}

export async function createVendor(req: AuthRequest, res: Response) {
  const name = String(req.body?.name || '').trim();
  const serviceCategory = String(req.body?.serviceCategory || '').trim();
  const contactPerson = String(req.body?.contactPerson || '').trim();
  const phone = String(req.body?.phone || '').trim();
  if (!name || !serviceCategory || !contactPerson || !phone) {
    throw new HttpError(400, 'Name, category, contact person, and phone are required.');
  }

  const [created] = await db
    .insert(vendors)
    .values({
      name,
      serviceCategory,
      contactPerson,
      phone,
      email: req.body?.email ? String(req.body.email).trim() : null,
      gstNumber: req.body?.gstNumber ? String(req.body.gstNumber).trim().toUpperCase() : null,
      panNumber: req.body?.panNumber ? String(req.body.panNumber).trim().toUpperCase() : null,
      bankName: req.body?.bankName ? String(req.body.bankName).trim() : null,
      bankAccountNo: req.body?.bankAccountNo ? String(req.body.bankAccountNo).trim() : null,
      ifscCode: req.body?.ifscCode ? String(req.body.ifscCode).trim().toUpperCase() : null,
      upiId: req.body?.upiId ? String(req.body.upiId).trim() : null,
      contractEnd: req.body?.contractEnd ? String(req.body.contractEnd) : null,
      monthlyFee: Number(req.body?.monthlyFee || 0).toFixed(2),
      status: req.body?.status === 'inactive' ? 'inactive' : 'active',
    })
    .returning();

  await recordAuditLog(req, {
    action: 'VENDOR_CREATED',
    entityType: 'vendor',
    entityId: created.id,
    summary: `Added vendor "${name}" (${serviceCategory})`,
  });

  res.status(201).json({ vendor: created });
}

export async function updateVendor(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [existing] = await db.select().from(vendors).where(eq(vendors.id, id));
  if (!existing) throw new HttpError(404, 'Vendor not found.');

  const updates: Record<string, unknown> = {};
  const strFields = [
    'name',
    'serviceCategory',
    'contactPerson',
    'phone',
    'email',
    'bankName',
    'bankAccountNo',
    'upiId',
  ] as const;
  for (const field of strFields) {
    if (req.body?.[field] !== undefined) {
      const val = String(req.body[field]).trim();
      updates[field] = val || null;
    }
  }
  if (req.body?.gstNumber !== undefined) {
    updates.gstNumber = String(req.body.gstNumber).trim().toUpperCase() || null;
  }
  if (req.body?.panNumber !== undefined) {
    updates.panNumber = String(req.body.panNumber).trim().toUpperCase() || null;
  }
  if (req.body?.ifscCode !== undefined) {
    updates.ifscCode = String(req.body.ifscCode).trim().toUpperCase() || null;
  }
  if (req.body?.contractEnd !== undefined) {
    updates.contractEnd = req.body.contractEnd ? String(req.body.contractEnd) : null;
  }
  if (req.body?.monthlyFee !== undefined) {
    updates.monthlyFee = Math.max(0, Number(req.body.monthlyFee || 0)).toFixed(2);
  }
  if (req.body?.status === 'active' || req.body?.status === 'inactive') {
    updates.status = req.body.status;
  }

  const [updated] = await db.update(vendors).set(updates).where(eq(vendors.id, id)).returning();
  await recordAuditLog(req, {
    action: 'VENDOR_UPDATED',
    entityType: 'vendor',
    entityId: updated.id,
    summary: `Updated vendor "${updated.name}"`,
  });
  res.json({ vendor: updated });
}

export async function deleteVendor(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const existingBills = await db
    .select({ id: vendorBills.id })
    .from(vendorBills)
    .where(eq(vendorBills.vendorId, id));
  if (existingBills.length > 0) {
    throw new HttpError(
      400,
      'Cannot delete vendor with existing bills. Mark the vendor as Inactive instead.'
    );
  }
  await db.delete(vendors).where(eq(vendors.id, id));
  await recordAuditLog(req, {
    action: 'VENDOR_DELETED',
    entityType: 'vendor',
    entityId: id,
    summary: `Deleted vendor #${id}`,
  });
  res.json({ deleted: true });
}

// ==================== VENDOR BILLS ====================

export async function listVendorBills(req: Request, res: Response) {
  const vendorFilter = req.query.vendorId ? Number(req.query.vendorId) : null;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';

  const [rows, itemRows] = await Promise.all([
    db
      .select({
        id: vendorBills.id,
        vendorId: vendorBills.vendorId,
        vendorName: vendors.name,
        vendorCategory: vendors.serviceCategory,
        billNumber: vendorBills.billNumber,
        category: vendorBills.category,
        billingPeriod: vendorBills.billingPeriod,
        description: vendorBills.description,
        subtotal: vendorBills.subtotal,
        gstAmount: vendorBills.gstAmount,
        tdsAmount: vendorBills.tdsAmount,
        totalAmount: vendorBills.totalAmount,
        paidAmount: vendorBills.paidAmount,
        billDate: vendorBills.billDate,
        dueDate: vendorBills.dueDate,
        status: vendorBills.status,
        attachmentUrl: vendorBills.attachmentUrl,
        expenseId: vendorBills.expenseId,
        journalEntryId: vendorBills.journalEntryId,
        approvedAt: vendorBills.approvedAt,
        createdAt: vendorBills.createdAt,
      })
      .from(vendorBills)
      .innerJoin(vendors, eq(vendorBills.vendorId, vendors.id))
      .orderBy(desc(vendorBills.billDate), desc(vendorBills.id)),
    db.select({ billId: vendorBillItems.billId }).from(vendorBillItems),
  ]);

  const itemCountMap = new Map<number, number>();
  for (const it of itemRows) {
    itemCountMap.set(it.billId, (itemCountMap.get(it.billId) || 0) + 1);
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const enriched = rows.map((b) => {
    const balanceDue = Math.max(0, Number(b.totalAmount) - Number(b.paidAmount));
    const isOverdue = b.status !== 'paid' && b.status !== 'cancelled' && String(b.dueDate) < todayStr;
    return {
      ...b,
      balanceDue: Number(balanceDue.toFixed(2)),
      isOverdue,
      itemCount: itemCountMap.get(b.id) || 0,
    };
  });

  const filtered = enriched.filter((b) => {
    if (vendorFilter && b.vendorId !== vendorFilter) return false;
    if (statusFilter === 'overdue') return b.isOverdue;
    if (statusFilter && statusFilter !== 'all' && b.status !== statusFilter) return false;
    return true;
  });

  res.json({ bills: filtered });
}

export async function getVendorBillDetail(req: Request, res: Response) {
  const id = Number(req.params.id);
  const [bill] = await db
    .select({
      id: vendorBills.id,
      vendorId: vendorBills.vendorId,
      vendorName: vendors.name,
      vendorCategory: vendors.serviceCategory,
      vendorPhone: vendors.phone,
      vendorEmail: vendors.email,
      vendorGst: vendors.gstNumber,
      vendorPan: vendors.panNumber,
      vendorBankName: vendors.bankName,
      vendorBankAccountNo: vendors.bankAccountNo,
      vendorIfsc: vendors.ifscCode,
      vendorUpi: vendors.upiId,
      billNumber: vendorBills.billNumber,
      category: vendorBills.category,
      billingPeriod: vendorBills.billingPeriod,
      description: vendorBills.description,
      subtotal: vendorBills.subtotal,
      gstAmount: vendorBills.gstAmount,
      tdsAmount: vendorBills.tdsAmount,
      totalAmount: vendorBills.totalAmount,
      paidAmount: vendorBills.paidAmount,
      billDate: vendorBills.billDate,
      dueDate: vendorBills.dueDate,
      status: vendorBills.status,
      attachmentUrl: vendorBills.attachmentUrl,
      expenseId: vendorBills.expenseId,
      journalEntryId: vendorBills.journalEntryId,
      approvedAt: vendorBills.approvedAt,
      createdAt: vendorBills.createdAt,
    })
    .from(vendorBills)
    .innerJoin(vendors, eq(vendorBills.vendorId, vendors.id))
    .where(eq(vendorBills.id, id));

  if (!bill) throw new HttpError(404, 'Vendor bill not found.');

  const [items, paymentRows] = await Promise.all([
    db
      .select()
      .from(vendorBillItems)
      .where(eq(vendorBillItems.billId, id))
      .orderBy(asc(vendorBillItems.sortOrder), asc(vendorBillItems.id)),
    db
      .select()
      .from(vendorPayments)
      .where(eq(vendorPayments.billId, id))
      .orderBy(desc(vendorPayments.paymentDate), desc(vendorPayments.id)),
  ]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const balanceDue = Math.max(0, Number(bill.totalAmount) - Number(bill.paidAmount));
  const isOverdue = bill.status !== 'paid' && bill.status !== 'cancelled' && String(bill.dueDate) < todayStr;

  res.json({
    bill: { ...bill, balanceDue: Number(balanceDue.toFixed(2)), isOverdue },
    items,
    payments: paymentRows,
  });
}

interface IncomingBillLine {
  itemType?: string;
  itemName?: string;
  description?: string;
  hsnSac?: string;
  quantity?: number | string;
  unit?: string;
  unitPrice?: number | string;
  gstRate?: number | string;
  tdsRate?: number | string;
}

export async function createVendorBill(req: AuthRequest, res: Response) {
  const vendorId = Number(req.body?.vendorId);
  if (!vendorId) throw new HttpError(400, 'Please select a vendor.');
  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, vendorId));
  if (!vendor) throw new HttpError(404, 'Vendor not found.');

  const billNumber = String(req.body?.billNumber || '').trim() || generateTicketCode('VB');
  const rawCat = String(req.body?.category || '').toLowerCase();
  const category = (VALID_EXPENSE_CATEGORIES.has(rawCat)
    ? rawCat
    : vendorCategoryToExpenseCategory(vendor.serviceCategory)) as typeof vendorBills.$inferInsert['category'];

  const billDate = String(req.body?.billDate || new Date().toISOString().slice(0, 10));
  const dueDate = String(
    req.body?.dueDate ||
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  );
  const billingPeriod = req.body?.billingPeriod ? String(req.body.billingPeriod).trim() : null;
  const attachmentUrl = req.file ? `/uploads/${req.file.filename}` : null;
  const approveNow = String(req.body?.approveNow || 'false').toLowerCase() === 'true';

  // Parse optional multi-line items (JSON array or JSON string via multipart/form-data)
  let rawItems: IncomingBillLine[] = [];
  if (Array.isArray(req.body?.items)) {
    rawItems = req.body.items;
  } else if (typeof req.body?.items === 'string' && req.body.items.trim()) {
    try {
      const parsed = JSON.parse(req.body.items);
      if (Array.isArray(parsed)) rawItems = parsed;
    } catch {
      throw new HttpError(400, 'Invalid line items JSON payload.');
    }
  }

  let subtotal = 0;
  let gstAmount = 0;
  let tdsAmount = 0;
  let totalAmount = 0;

  const computedItems: {
    itemType: string;
    itemName: string;
    description: string | null;
    hsnSac: string | null;
    quantity: string;
    unit: string;
    unitPrice: string;
    lineSubtotal: string;
    gstRate: string;
    gstAmount: string;
    tdsRate: string;
    tdsAmount: string;
    lineTotal: string;
    sortOrder: number;
  }[] = [];

  if (rawItems.length > 0) {
    rawItems.forEach((line, idx) => {
      const itemName = String(line.itemName || '').trim();
      if (!itemName) {
        throw new HttpError(400, `Line item #${idx + 1}: Product / Service name is required.`);
      }
      const quantity = Number(line.quantity ?? 0);
      const unitPrice = Number(line.unitPrice ?? 0);
      const gstRate = Math.max(0, Number(line.gstRate ?? 0));
      const tdsRate = Math.max(0, Number(line.tdsRate ?? 0));
      if (!Number.isFinite(quantity) || quantity <= 0) {
        throw new HttpError(400, `Line item "${itemName}": Quantity must be greater than 0.`);
      }
      if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        throw new HttpError(400, `Line item "${itemName}": Rate cannot be negative.`);
      }

      const lineSub = Number((quantity * unitPrice).toFixed(2));
      const lineGst = Number(((lineSub * gstRate) / 100).toFixed(2));
      const lineTds = Number(((lineSub * tdsRate) / 100).toFixed(2));
      const lineTot = Number((lineSub + lineGst - lineTds).toFixed(2));

      subtotal += lineSub;
      gstAmount += lineGst;
      tdsAmount += lineTds;
      totalAmount += lineTot;

      computedItems.push({
        itemType: line.itemType === 'product' ? 'product' : 'service',
        itemName,
        description: line.description ? String(line.description).trim() : null,
        hsnSac: line.hsnSac ? String(line.hsnSac).trim().toUpperCase() : null,
        quantity: quantity.toFixed(2),
        unit: String(line.unit || 'Nos').trim() || 'Nos',
        unitPrice: unitPrice.toFixed(2),
        lineSubtotal: lineSub.toFixed(2),
        gstRate: gstRate.toFixed(2),
        gstAmount: lineGst.toFixed(2),
        tdsRate: tdsRate.toFixed(2),
        tdsAmount: lineTds.toFixed(2),
        lineTotal: lineTot.toFixed(2),
        sortOrder: idx,
      });
    });
    subtotal = Number(subtotal.toFixed(2));
    gstAmount = Number(gstAmount.toFixed(2));
    tdsAmount = Number(tdsAmount.toFixed(2));
    totalAmount = Number(totalAmount.toFixed(2));
  } else {
    subtotal = Number(req.body?.subtotal || 0);
    gstAmount = Math.max(0, Number(req.body?.gstAmount || 0));
    tdsAmount = Math.max(0, Number(req.body?.tdsAmount || 0));
    totalAmount = Number((subtotal + gstAmount - tdsAmount).toFixed(2));
  }

  const descriptionInput = String(req.body?.description || '').trim();
  const description =
    descriptionInput ||
    (computedItems.length > 0
      ? computedItems
          .map((i) => i.itemName)
          .slice(0, 3)
          .join(', ') + (computedItems.length > 3 ? ` +${computedItems.length - 3} more` : '')
      : '');

  if (!description) throw new HttpError(400, 'Please add at least one line item or a description.');
  if (subtotal <= 0 || totalAmount <= 0) {
    throw new HttpError(400, 'Subtotal and Net Payable total must be greater than zero.');
  }

  let [created] = await db
    .insert(vendorBills)
    .values({
      vendorId,
      billNumber,
      category,
      billingPeriod,
      description,
      subtotal: subtotal.toFixed(2),
      gstAmount: gstAmount.toFixed(2),
      tdsAmount: tdsAmount.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      paidAmount: '0.00',
      billDate,
      dueDate,
      status: 'pending',
      attachmentUrl,
      createdByUserId: req.user?.id ?? null,
    })
    .returning();

  if (computedItems.length > 0) {
    await db.insert(vendorBillItems).values(
      computedItems.map((it) => ({
        billId: created.id,
        ...it,
      }))
    );
  } else {
    const gstRate = subtotal > 0 ? (gstAmount / subtotal) * 100 : 0;
    const tdsRate = subtotal > 0 ? (tdsAmount / subtotal) * 100 : 0;
    await db.insert(vendorBillItems).values({
      billId: created.id,
      itemType: 'service',
      itemName: description.slice(0, 150),
      quantity: '1.00',
      unit: 'Service',
      unitPrice: subtotal.toFixed(2),
      lineSubtotal: subtotal.toFixed(2),
      gstRate: gstRate.toFixed(2),
      gstAmount: gstAmount.toFixed(2),
      tdsRate: tdsRate.toFixed(2),
      tdsAmount: tdsAmount.toFixed(2),
      lineTotal: totalAmount.toFixed(2),
      sortOrder: 0,
    });
  }

  if (approveNow) {
    created = await approveBillInternal(created, vendor.name, req.user?.id);
  }

  await recordAuditLog(req, {
    action: approveNow ? 'VENDOR_BILL_CREATED_APPROVED' : 'VENDOR_BILL_CREATED',
    entityType: 'vendor_bill',
    entityId: created.id,
    summary: `Created vendor bill ${billNumber} (${computedItems.length || 1} line item${computedItems.length === 1 ? '' : 's'}) for ${vendor.name} — ₹${totalAmount.toFixed(2)}${approveNow ? ' [Auto-Approved]' : ''}`,
  });

  res.status(201).json({ bill: created, itemCount: computedItems.length || 1 });
}

export async function generateMonthlyVendorBills(req: AuthRequest, res: Response) {
  const month = Number(req.body?.month || new Date().getMonth() + 1);
  const year = Number(req.body?.year || new Date().getFullYear());
  if (month < 1 || month > 12 || year < 2020 || year > 2040) {
    throw new HttpError(400, 'Invalid month or year.');
  }
  const gstPercent = Math.max(0, Number(req.body?.gstPercent ?? 18));
  const tdsPercent = Math.max(0, Number(req.body?.tdsPercent ?? 2));

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const billingPeriod = `${monthNames[month - 1]} ${year}`;
  const ym = `${year}${String(month).padStart(2, '0')}`;
  const billDate = `${year}-${String(month).padStart(2, '0')}-01`;
  const dueDate = `${year}-${String(month).padStart(2, '0')}-15`;

  const [activeVendors, existingBills] = await Promise.all([
    db.select().from(vendors).where(eq(vendors.status, 'active')),
    db.select().from(vendorBills),
  ]);

  let createdCount = 0;
  let skippedCount = 0;

  for (const v of activeVendors) {
    const subtotal = Number(v.monthlyFee || 0);
    if (subtotal <= 0) {
      skippedCount += 1;
      continue;
    }
    const alreadyExists = existingBills.some(
      (b) => b.vendorId === v.id && b.billingPeriod === billingPeriod && b.status !== 'cancelled'
    );
    if (alreadyExists) {
      skippedCount += 1;
      continue;
    }

    const gstAmount = Number(((subtotal * gstPercent) / 100).toFixed(2));
    const tdsAmount = Number(((subtotal * tdsPercent) / 100).toFixed(2));
    const totalAmount = Number((subtotal + gstAmount - tdsAmount).toFixed(2));
    const code = v.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'VND';
    const billNumber = `VB-${ym}-${code}-${v.id}`;
    const category = vendorCategoryToExpenseCategory(v.serviceCategory) as typeof vendorBills.$inferInsert['category'];

    const [createdBill] = await db.insert(vendorBills).values({
      vendorId: v.id,
      billNumber,
      category,
      billingPeriod,
      description: `Monthly ${v.serviceCategory} contract — ${billingPeriod}`,
      subtotal: subtotal.toFixed(2),
      gstAmount: gstAmount.toFixed(2),
      tdsAmount: tdsAmount.toFixed(2),
      totalAmount: totalAmount.toFixed(2),
      paidAmount: '0.00',
      billDate,
      dueDate,
      status: 'pending',
      createdByUserId: req.user?.id ?? null,
    }).returning();
    await db.insert(vendorBillItems).values({
      billId: createdBill.id,
      itemType: 'service',
      itemName: `Monthly ${v.serviceCategory} Contract`,
      description: `Recurring monthly contract — ${billingPeriod}`,
      quantity: '1.00',
      unit: 'Month',
      unitPrice: subtotal.toFixed(2),
      lineSubtotal: subtotal.toFixed(2),
      gstRate: gstPercent.toFixed(2),
      gstAmount: gstAmount.toFixed(2),
      tdsRate: tdsPercent.toFixed(2),
      tdsAmount: tdsAmount.toFixed(2),
      lineTotal: totalAmount.toFixed(2),
      sortOrder: 0,
    });
    createdCount += 1;
  }

  await recordAuditLog(req, {
    action: 'VENDOR_BILLS_GENERATED',
    entityType: 'vendor_bill',
    summary: `Generated ${createdCount} vendor bills for ${billingPeriod} (${skippedCount} skipped)`,
  });

  res.status(201).json({ billingPeriod, createdCount, skippedCount });
}

export async function approveVendorBill(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [bill] = await db.select().from(vendorBills).where(eq(vendorBills.id, id));
  if (!bill) throw new HttpError(404, 'Vendor bill not found.');
  if (bill.status === 'cancelled') throw new HttpError(400, 'Cannot approve a cancelled bill.');
  if (bill.status !== 'pending') {
    throw new HttpError(400, `Bill is already ${bill.status}.`);
  }

  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, bill.vendorId));
  const updated = await approveBillInternal(bill, vendor?.name || 'Vendor', req.user?.id);

  await recordAuditLog(req, {
    action: 'VENDOR_BILL_APPROVED',
    entityType: 'vendor_bill',
    entityId: bill.id,
    summary: `Approved vendor bill ${bill.billNumber} (${vendor?.name}) — ₹${bill.totalAmount} posted to Accounts Payable`,
  });

  res.json({ bill: updated });
}

export async function cancelVendorBill(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [bill] = await db.select().from(vendorBills).where(eq(vendorBills.id, id));
  if (!bill) throw new HttpError(404, 'Vendor bill not found.');
  if (Number(bill.paidAmount) > 0) {
    throw new HttpError(400, 'Cannot cancel a bill that already has payments recorded.');
  }
  const [updated] = await db
    .update(vendorBills)
    .set({ status: 'cancelled' })
    .where(eq(vendorBills.id, id))
    .returning();
  await recordAuditLog(req, {
    action: 'VENDOR_BILL_CANCELLED',
    entityType: 'vendor_bill',
    entityId: id,
    summary: `Cancelled vendor bill ${bill.billNumber}`,
  });
  res.json({ bill: updated });
}

export async function deleteVendorBill(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const [bill] = await db.select().from(vendorBills).where(eq(vendorBills.id, id));
  if (!bill) throw new HttpError(404, 'Vendor bill not found.');
  if (Number(bill.paidAmount) > 0) {
    throw new HttpError(400, 'Cannot delete a bill with recorded payments.');
  }
  await db.delete(vendorBills).where(eq(vendorBills.id, id));
  res.json({ deleted: true });
}

// ==================== VENDOR PAYMENTS ====================

export async function listVendorPayments(req: Request, res: Response) {
  const vendorFilter = req.query.vendorId ? Number(req.query.vendorId) : null;
  const rows = await db
    .select({
      id: vendorPayments.id,
      voucherNumber: vendorPayments.voucherNumber,
      billId: vendorPayments.billId,
      billNumber: vendorBills.billNumber,
      billingPeriod: vendorBills.billingPeriod,
      vendorId: vendorPayments.vendorId,
      vendorName: vendors.name,
      category: vendorBills.category,
      amount: vendorPayments.amount,
      paymentMethod: vendorPayments.paymentMethod,
      paymentDate: vendorPayments.paymentDate,
      referenceNo: vendorPayments.referenceNo,
      notes: vendorPayments.notes,
      journalEntryId: vendorPayments.journalEntryId,
      createdAt: vendorPayments.createdAt,
    })
    .from(vendorPayments)
    .innerJoin(vendorBills, eq(vendorPayments.billId, vendorBills.id))
    .innerJoin(vendors, eq(vendorPayments.vendorId, vendors.id))
    .orderBy(desc(vendorPayments.paymentDate), desc(vendorPayments.id));

  const filtered = vendorFilter ? rows.filter((r) => r.vendorId === vendorFilter) : rows;
  res.json({ payments: filtered });
}

export async function payVendorBill(req: AuthRequest, res: Response) {
  const billId = Number(req.params.id);
  const [billRow] = await db.select().from(vendorBills).where(eq(vendorBills.id, billId));
  if (!billRow) throw new HttpError(404, 'Vendor bill not found.');
  if (billRow.status === 'cancelled') throw new HttpError(400, 'Cannot pay a cancelled bill.');
  if (billRow.status === 'paid') throw new HttpError(400, 'This bill is already fully paid.');

  const remaining = Number((Number(billRow.totalAmount) - Number(billRow.paidAmount)).toFixed(2));
  const amount = Number(req.body?.amount ?? remaining);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new HttpError(400, 'Payment amount must be greater than zero.');
  }
  if (amount > remaining + 0.01) {
    throw new HttpError(
      400,
      `Payment amount (₹${amount.toFixed(2)}) exceeds balance due (₹${remaining.toFixed(2)}).`
    );
  }

  const rawMethod = String(req.body?.paymentMethod || 'neft').toLowerCase();
  const paymentMethod = VALID_PAY_METHODS.has(rawMethod) ? rawMethod : 'neft';
  const paymentDate = String(req.body?.paymentDate || new Date().toISOString().slice(0, 10));
  const referenceNo = req.body?.referenceNo ? String(req.body.referenceNo).trim() : null;
  const notes = req.body?.notes ? String(req.body.notes).trim() : null;

  const [vendor] = await db.select().from(vendors).where(eq(vendors.id, billRow.vendorId));
  const vendorName = vendor?.name || 'Vendor';

  // Auto-accrue AP journal if bill wasn't explicitly approved yet
  const approvedBill =
    billRow.status === 'pending' && !billRow.journalEntryId
      ? await approveBillInternal(billRow, vendorName, req.user?.id)
      : billRow;

  const voucherNumber = generateTicketCode('VPAY');
  const bankOrCashCode = paymentMethod === 'cash' ? '1001' : '1002';

  // Double-entry payout: Dr Accounts Payable (2101) / Cr Bank or Cash
  const jvId = await postBalancedJournal({
    entryDate: paymentDate,
    description: `Vendor Payment ${voucherNumber}: ${vendorName} (${approvedBill.billNumber})`,
    debitAccountCode: '2101',
    creditAccountCode: bankOrCashCode,
    amount,
    memo: `${paymentMethod.toUpperCase()}${referenceNo ? ` Ref: ${referenceNo}` : ''}`,
    referenceType: 'vendor_payment',
    referenceId: approvedBill.id,
    userId: req.user?.id,
  });

  // Insert payment record
  const [payment] = await db
    .insert(vendorPayments)
    .values({
      billId: approvedBill.id,
      vendorId: approvedBill.vendorId,
      voucherNumber,
      amount: amount.toFixed(2),
      paymentMethod,
      paymentDate,
      referenceNo,
      notes,
      journalEntryId: jvId,
      recordedByUserId: req.user?.id ?? null,
    })
    .returning();

  // Mirror into society_expenses so Income vs Expense summary stays accurate
  const [expense] = await db
    .insert(societyExpenses)
    .values({
      voucherNumber,
      category: approvedBill.category,
      vendorName,
      description: `Bill ${approvedBill.billNumber} payment (${paymentMethod.toUpperCase()}${referenceNo ? `, ${referenceNo}` : ''})`,
      amount: amount.toFixed(2),
      expenseDate: paymentDate,
      status: 'paid',
      invoiceRef: approvedBill.billNumber,
      recordedByUserId: req.user?.id ?? null,
    })
    .returning();

  const newPaid = Number((Number(approvedBill.paidAmount) + amount).toFixed(2));
  const newStatus = newPaid >= Number(approvedBill.totalAmount) - 0.01 ? 'paid' : 'partial';

  const [updatedBill] = await db
    .update(vendorBills)
    .set({
      paidAmount: newPaid.toFixed(2),
      status: newStatus,
      expenseId: approvedBill.expenseId || expense.id,
    })
    .where(eq(vendorBills.id, approvedBill.id))
    .returning();

  await recordAuditLog(req, {
    action: 'VENDOR_PAYMENT_RECORDED',
    entityType: 'vendor_payment',
    entityId: payment.id,
    summary: `Paid ₹${amount.toFixed(2)} to ${vendorName} for bill ${approvedBill.billNumber} (${voucherNumber}, ${paymentMethod.toUpperCase()})`,
  });

  res.status(201).json({ payment, bill: updatedBill, expense });
}
