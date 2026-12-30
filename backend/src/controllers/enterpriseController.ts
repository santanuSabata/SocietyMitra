import { Request, Response } from 'express';
import { asc, desc, eq } from 'drizzle-orm';
import {
  db,
  chartOfAccounts,
  journalEntries,
  journalEntryLines,
  documents,
  meetings,
  vendors,
  blacklistedVisitors,
  auditLogs,
} from '../../../src/db';
import { generateTicketCode } from '../services/otpService';
import { AuthRequest } from '../middleware/auth';
import { recordAuditLog } from '../middleware/auditLogger';
import { HttpError } from '../middleware/errorHandler';

// ==================== DOUBLE-ENTRY ACCOUNTING ====================

export async function listChartOfAccounts(_req: Request, res: Response) {
  const [accounts, lines] = await Promise.all([
    db.select().from(chartOfAccounts).orderBy(asc(chartOfAccounts.code)),
    db.select().from(journalEntryLines),
  ]);

  const enriched = accounts.map((acc) => {
    const accLines = lines.filter((l) => l.accountId === acc.id);
    const totalDebit = accLines.reduce((s, l) => s + Number(l.debit), 0);
    const totalCredit = accLines.reduce((s, l) => s + Number(l.credit), 0);
    const balance =
      acc.accountType === 'asset' || acc.accountType === 'expense'
        ? totalDebit - totalCredit
        : totalCredit - totalDebit;
    return {
      ...acc,
      totalDebit: Number(totalDebit.toFixed(2)),
      totalCredit: Number(totalCredit.toFixed(2)),
      balance: Number(balance.toFixed(2)),
    };
  });

  res.json({ accounts: enriched });
}

export async function listJournalEntries(_req: Request, res: Response) {
  const [entries, lines, accounts] = await Promise.all([
    db.select().from(journalEntries).orderBy(desc(journalEntries.entryDate), desc(journalEntries.id)),
    db.select().from(journalEntryLines),
    db.select().from(chartOfAccounts),
  ]);

  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const result = entries.map((e) => {
    const eLines = lines
      .filter((l) => l.journalEntryId === e.id)
      .map((l) => ({
        ...l,
        accountCode: accMap.get(l.accountId)?.code || '',
        accountName: accMap.get(l.accountId)?.name || '',
      }));
    const totalDebit = eLines.reduce((s, l) => s + Number(l.debit), 0);
    const totalCredit = eLines.reduce((s, l) => s + Number(l.credit), 0);
    return {
      ...e,
      totalDebit: Number(totalDebit.toFixed(2)),
      totalCredit: Number(totalCredit.toFixed(2)),
      lines: eLines,
    };
  });

  res.json({ entries: result });
}

export async function createJournalEntry(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const entryDate = String(req.body?.entryDate || new Date().toISOString().split('T')[0]);
  const description = String(req.body?.description || '').trim();
  const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];

  if (!description || rawLines.length < 2) {
    throw new HttpError(400, 'Provide a description and at least 2 journal entry lines.');
  }

  let totalDebit = 0;
  let totalCredit = 0;
  const cleanLines = rawLines.map((l: { accountId?: unknown; debit?: unknown; credit?: unknown; memo?: unknown }) => {
    const accountId = Number(l.accountId);
    const debit = Math.max(0, Number(l.debit || 0));
    const credit = Math.max(0, Number(l.credit || 0));
    if (!accountId || (debit === 0 && credit === 0)) {
      throw new HttpError(400, 'Each line needs a valid account and non-zero debit or credit.');
    }
    totalDebit += debit;
    totalCredit += credit;
    return {
      accountId,
      debit: debit.toFixed(2),
      credit: credit.toFixed(2),
      memo: typeof l.memo === 'string' ? l.memo.trim().slice(0, 200) : null,
    };
  });

  // Strict double-entry balance invariant
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new HttpError(
      400,
      `Unbalanced journal entry rejected: Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}).`
    );
  }

  const entryNumber = generateTicketCode('JV');
  const [entry] = await db
    .insert(journalEntries)
    .values({
      entryNumber,
      entryDate,
      description,
      referenceType: 'manual_journal',
      createdByUserId: req.user.id,
    })
    .returning();

  await db.insert(journalEntryLines).values(
    cleanLines.map((l: { accountId: number; debit: string; credit: string; memo: string | null }) => ({
      journalEntryId: entry.id,
      ...l,
    }))
  );

  await recordAuditLog(req, {
    action: 'JOURNAL_CREATED',
    entityType: 'journal_entry',
    entityId: entry.id,
    summary: `Posted balanced journal ${entryNumber}: ${description} (₹${totalDebit.toFixed(2)})`,
  });

  res.status(201).json({ entry, totalDebit, totalCredit });
}

export async function getTrialBalance(_req: Request, res: Response) {
  const [accounts, lines] = await Promise.all([
    db.select().from(chartOfAccounts).orderBy(asc(chartOfAccounts.code)),
    db.select().from(journalEntryLines),
  ]);

  let grandDebit = 0;
  let grandCredit = 0;
  const rows = accounts.map((acc) => {
    const accLines = lines.filter((l) => l.accountId === acc.id);
    const debit = accLines.reduce((s, l) => s + Number(l.debit), 0);
    const credit = accLines.reduce((s, l) => s + Number(l.credit), 0);
    grandDebit += debit;
    grandCredit += credit;
    return {
      id: acc.id,
      code: acc.code,
      name: acc.name,
      accountType: acc.accountType,
      debit: Number(debit.toFixed(2)),
      credit: Number(credit.toFixed(2)),
    };
  });

  res.json({
    rows: rows.filter((r) => r.debit > 0 || r.credit > 0),
    grandDebit: Number(grandDebit.toFixed(2)),
    grandCredit: Number(grandCredit.toFixed(2)),
    balanced: Math.abs(grandDebit - grandCredit) <= 0.01,
  });
}

// ==================== DOCUMENT REPOSITORY ====================

export async function listDocuments(req: AuthRequest, res: Response) {
  const rows = await db.select().from(documents).orderBy(desc(documents.createdAt));
  const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';
  const visible = isAdmin ? rows : rows.filter((d) => d.visibility === 'all');
  res.json({ documents: visible });
}

export async function createDocument(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const title = String(req.body?.title || '').trim();
  const category = String(req.body?.category || 'rwa').trim();
  const description = String(req.body?.description || '').trim();
  const visibility = ['all', 'admin_only', 'committee'].includes(req.body?.visibility)
    ? req.body.visibility
    : 'all';

  if (!title) throw new HttpError(400, 'Document title is required.');
  if (!req.file) throw new HttpError(400, 'Please attach a PDF or image file.');

  const [created] = await db
    .insert(documents)
    .values({
      title,
      category,
      description: description || null,
      fileUrl: `/uploads/${req.file.filename}`,
      fileName: req.file.originalname,
      visibility,
      uploadedByUserId: req.user.id,
    })
    .returning();

  await recordAuditLog(req, {
    action: 'DOCUMENT_UPLOADED',
    entityType: 'document',
    entityId: created.id,
    summary: `Uploaded document "${title}" (${category}, ${visibility})`,
  });

  res.status(201).json({ document: created });
}

export async function deleteDocument(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  await db.delete(documents).where(eq(documents.id, id));
  await recordAuditLog(req, {
    action: 'DOCUMENT_DELETED',
    entityType: 'document',
    entityId: id,
    summary: `Deleted document #${id}`,
  });
  res.json({ deleted: true });
}

// ==================== MEETINGS & AGM ====================

export async function listMeetings(_req: Request, res: Response) {
  const rows = await db
    .select()
    .from(meetings)
    .orderBy(desc(meetings.meetingDate), desc(meetings.id));
  res.json({ meetings: rows });
}

export async function createMeeting(req: AuthRequest, res: Response) {
  if (!req.user) throw new HttpError(401, 'Not authenticated');
  const title = String(req.body?.title || '').trim();
  const meetingType = ['agm', 'sgm', 'committee', 'event'].includes(req.body?.meetingType)
    ? req.body.meetingType
    : 'agm';
  const meetingDate = String(req.body?.meetingDate || '');
  const startTime = String(req.body?.startTime || '10:30');
  const venue = String(req.body?.venue || '').trim();
  const agenda = String(req.body?.agenda || '').trim();

  if (!title || !meetingDate || !venue || !agenda) {
    throw new HttpError(400, 'Title, date, venue, and agenda are required.');
  }

  const [created] = await db
    .insert(meetings)
    .values({
      title,
      meetingType,
      meetingDate,
      startTime,
      venue,
      agenda,
      status: 'scheduled',
      createdByUserId: req.user.id,
    })
    .returning();

  await recordAuditLog(req, {
    action: 'MEETING_SCHEDULED',
    entityType: 'meeting',
    entityId: created.id,
    summary: `Scheduled ${meetingType.toUpperCase()} "${title}" on ${meetingDate}`,
  });

  res.status(201).json({ meeting: created });
}

export async function updateMeeting(req: AuthRequest, res: Response) {
  const id = Number(req.params.id);
  const updates: Record<string, unknown> = {};
  if (typeof req.body?.minutes === 'string') updates.minutes = req.body.minutes;
  if (typeof req.body?.resolution === 'string') updates.resolution = req.body.resolution;
  if (req.body?.attendeesCount !== undefined) updates.attendeesCount = Number(req.body.attendeesCount);
  if (['scheduled', 'completed', 'cancelled'].includes(req.body?.status)) {
    updates.status = req.body.status;
  }

  const [updated] = await db
    .update(meetings)
    .set(updates)
    .where(eq(meetings.id, id))
    .returning();
  if (!updated) throw new HttpError(404, 'Meeting not found.');
  res.json({ meeting: updated });
}

export async function deleteMeeting(req: Request, res: Response) {
  const id = Number(req.params.id);
  await db.delete(meetings).where(eq(meetings.id, id));
  res.json({ deleted: true });
}

// ==================== VENDORS & BLACKLIST ====================

export async function listVendors(_req: Request, res: Response) {
  const rows = await db.select().from(vendors).orderBy(asc(vendors.name));
  res.json({ vendors: rows });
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
      contractEnd: req.body?.contractEnd ? String(req.body.contractEnd) : null,
      monthlyFee: Number(req.body?.monthlyFee || 0).toFixed(2),
    })
    .returning();
  res.status(201).json({ vendor: created });
}

export async function deleteVendor(req: Request, res: Response) {
  await db.delete(vendors).where(eq(vendors.id, Number(req.params.id)));
  res.json({ deleted: true });
}

export async function listBlacklist(_req: Request, res: Response) {
  const rows = await db.select().from(blacklistedVisitors).orderBy(desc(blacklistedVisitors.createdAt));
  res.json({ blacklist: rows });
}

export async function addBlacklist(req: AuthRequest, res: Response) {
  const fullName = String(req.body?.fullName || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const reason = String(req.body?.reason || '').trim();
  if (!fullName || !phone || !reason) {
    throw new HttpError(400, 'Name, phone, and reason are required.');
  }
  const [created] = await db
    .insert(blacklistedVisitors)
    .values({
      fullName,
      phone,
      reason,
      addedByUserId: req.user?.id ?? null,
    })
    .returning();
  await recordAuditLog(req, {
    action: 'VISITOR_BLACKLISTED',
    entityType: 'blacklisted_visitor',
    entityId: created.id,
    summary: `Blacklisted ${fullName} (${phone}): ${reason}`,
  });
  res.status(201).json({ entry: created });
}

export async function deleteBlacklist(req: Request, res: Response) {
  await db.delete(blacklistedVisitors).where(eq(blacklistedVisitors.id, Number(req.params.id)));
  res.json({ deleted: true });
}

// ==================== AUDIT LOGS ====================

export async function listAuditLogs(_req: Request, res: Response) {
  const rows = await db
    .select()
    .from(auditLogs)
    .orderBy(desc(auditLogs.createdAt))
    .limit(100);
  res.json({ logs: rows });
}
