import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { desc, eq } from 'drizzle-orm';
import {
  db,
  units,
  maintenanceInvoices,
  payments,
  societyExpenses,
  helpdeskTickets,
  visitorLogs,
  dailyStaff,
  staffAttendance,
  amenities,
  amenityBookings,
  users,
  vendors,
  vendorBills,
  vendorPayments,
} from '../../../src/db';
import { env } from '../config/env';

export type ReportPreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type ReportKey =
  | 'maintenance_collection'
  | 'outstanding_payments'
  | 'flat_wise_collection'
  | 'income_expense'
  | 'bank_reconciliation'
  | 'complaints'
  | 'visitors'
  | 'staff_attendance'
  | 'vendor_payments'
  | 'amenity_bookings';

export interface ReportResult {
  key: ReportKey;
  title: string;
  dateRangeLabel: string;
  from: string;
  to: string;
  headers: string[];
  rows: (string | number)[][];
  summary: { label: string; value: string }[];
}

export function resolveDateRange(
  preset: string,
  customFrom?: string,
  customTo?: string
): { start: Date; end: Date; label: string; from: string; to: string } {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  const iso = (d: Date) => d.toISOString().split('T')[0];

  let start = startOfDay(now);
  let end = endOfDay(now);
  let label = 'Today';

  if (preset === 'yesterday') {
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    start = startOfDay(y);
    end = endOfDay(y);
    label = 'Yesterday';
  } else if (preset === 'this_week') {
    const day = now.getDay();
    const diff = day === 0 ? 6 : day - 1;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff);
    start = startOfDay(mon);
    end = endOfDay(now);
    label = 'This Week';
  } else if (preset === 'this_month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end = endOfDay(now);
    label = 'This Month';
  } else if (preset === 'last_month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    label = 'Last Month';
  } else if (preset === 'this_year') {
    start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
    end = endOfDay(now);
    label = 'This Year';
  } else if (preset === 'custom' && customFrom && customTo) {
    start = startOfDay(new Date(customFrom));
    end = endOfDay(new Date(customTo));
    label = `Custom (${customFrom} to ${customTo})`;
  } else if (preset !== 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    end = endOfDay(now);
    label = 'This Month';
  }

  return { start, end, label, from: iso(start), to: iso(end) };
}

const inRange = (value: Date | string | null | undefined, start: Date, end: Date): boolean => {
  if (!value) return false;
  const d = new Date(value);
  return d >= start && d <= end;
};

const fmtDate = (value: Date | string | null | undefined): string => {
  if (!value) return '—';
  return new Date(value).toISOString().split('T')[0];
};

export const REPORT_CATALOG: { key: ReportKey; title: string; description: string }[] = [
  { key: 'maintenance_collection', title: 'Maintenance Collection Report', description: 'Received payments, receipt numbers, modes & refs.' },
  { key: 'outstanding_payments', title: 'Outstanding Payment Report', description: 'Unpaid, partial & overdue maintenance invoices.' },
  { key: 'flat_wise_collection', title: 'Flat-wise Collection', description: 'Per-flat billed vs collected vs balance summary.' },
  { key: 'income_expense', title: 'Income & Expense Report', description: 'Combined society cash inflows vs vendor expenses.' },
  { key: 'bank_reconciliation', title: 'Bank Reconciliation Report', description: 'Digital/bank-matched receipts vs cash/cheque items.' },
  { key: 'complaints', title: 'Complaint Report', description: 'Helpdesk tickets, categories, priority, SLA & status.' },
  { key: 'visitors', title: 'Visitor Report', description: 'Guest, delivery & cab gate entries, exits & denials.' },
  { key: 'staff_attendance', title: 'Staff Attendance Report', description: 'Daily help check-in/out logs & hours inside.' },
  { key: 'vendor_payments', title: 'Vendor Payment Report', description: 'Society vendor vouchers, categories & payout status.' },
  { key: 'amenity_bookings', title: 'Amenity Booking Report', description: 'Facility reservations, slots, charges & status.' },
];

export async function generateReportData(
  key: ReportKey,
  preset: string,
  customFrom?: string,
  customTo?: string
): Promise<ReportResult> {
  const { start, end, label, from, to } = resolveDateRange(preset, customFrom, customTo);
  const base = { key, dateRangeLabel: label, from, to };

  if (key === 'maintenance_collection') {
    const all = await db
      .select({
        receiptNumber: payments.receiptNumber,
        invoiceNumber: maintenanceInvoices.invoiceNumber,
        flatNumber: units.flatNumber,
        amount: payments.amount,
        method: payments.method,
        transactionRef: payments.transactionRef,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .innerJoin(maintenanceInvoices, eq(payments.invoiceId, maintenanceInvoices.id))
      .innerJoin(units, eq(payments.unitId, units.id))
      .orderBy(desc(payments.paidAt));

    const filtered = all.filter((r) => inRange(r.paidAt, start, end));
    const total = filtered.reduce((s, r) => s + Number(r.amount), 0);
    return {
      ...base,
      title: 'Maintenance Collection Report',
      headers: ['Receipt #', 'Invoice #', 'Flat', 'Amount (INR)', 'Mode', 'Txn Ref', 'Paid Date'],
      rows: filtered.map((r) => [
        r.receiptNumber,
        r.invoiceNumber,
        r.flatNumber,
        Number(r.amount),
        r.method.toUpperCase(),
        r.transactionRef || '—',
        fmtDate(r.paidAt),
      ]),
      summary: [
        { label: 'Payments', value: String(filtered.length) },
        { label: 'Total Collected', value: `INR ${total.toFixed(2)}` },
      ],
    };
  }

  if (key === 'outstanding_payments') {
    const all = await db
      .select({
        invoiceNumber: maintenanceInvoices.invoiceNumber,
        flatNumber: units.flatNumber,
        billingMonth: maintenanceInvoices.billingMonth,
        billingYear: maintenanceInvoices.billingYear,
        totalAmount: maintenanceInvoices.totalAmount,
        latePenalty: maintenanceInvoices.latePenalty,
        dueDate: maintenanceInvoices.dueDate,
        status: maintenanceInvoices.status,
        generatedAt: maintenanceInvoices.generatedAt,
      })
      .from(maintenanceInvoices)
      .innerJoin(units, eq(maintenanceInvoices.unitId, units.id))
      .orderBy(units.flatNumber);

    const filtered = all.filter(
      (r) => r.status !== 'paid' && inRange(r.dueDate, start, end)
    );
    const total = filtered.reduce((s, r) => s + Number(r.totalAmount), 0);
    const overdueCount = filtered.filter((r) => r.status === 'overdue').length;
    return {
      ...base,
      title: 'Outstanding Payment Report',
      headers: ['Invoice #', 'Flat', 'Period', 'Late Penalty (INR)', 'Total Due (INR)', 'Due Date', 'Status'],
      rows: filtered.map((r) => [
        r.invoiceNumber,
        r.flatNumber,
        `${r.billingMonth}/${r.billingYear}`,
        Number(r.latePenalty),
        Number(r.totalAmount),
        String(r.dueDate),
        r.status.toUpperCase(),
      ]),
      summary: [
        { label: 'Unpaid Bills', value: String(filtered.length) },
        { label: 'Overdue Bills', value: String(overdueCount) },
        { label: 'Total Pending', value: `INR ${total.toFixed(2)}` },
      ],
    };
  }

  if (key === 'flat_wise_collection') {
    const [allInvoices, allPayments] = await Promise.all([
      db
        .select({
          flatNumber: units.flatNumber,
          unitId: maintenanceInvoices.unitId,
          totalAmount: maintenanceInvoices.totalAmount,
          dueDate: maintenanceInvoices.dueDate,
        })
        .from(maintenanceInvoices)
        .innerJoin(units, eq(maintenanceInvoices.unitId, units.id)),
      db.select().from(payments),
    ]);

    const map = new Map<string, { billed: number; paid: number }>();
    for (const inv of allInvoices) {
      if (!inRange(inv.dueDate, start, end)) continue;
      const cur = map.get(inv.flatNumber) || { billed: 0, paid: 0 };
      cur.billed += Number(inv.totalAmount);
      map.set(inv.flatNumber, cur);
    }
    const unitToFlat = new Map(allInvoices.map((i) => [i.unitId, i.flatNumber]));
    for (const p of allPayments) {
      if (!inRange(p.paidAt, start, end)) continue;
      const flat = unitToFlat.get(p.unitId);
      if (!flat) continue;
      const cur = map.get(flat) || { billed: 0, paid: 0 };
      cur.paid += Number(p.amount);
      map.set(flat, cur);
    }

    const sorted = Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const totalBilled = sorted.reduce((s, [, v]) => s + v.billed, 0);
    const totalPaid = sorted.reduce((s, [, v]) => s + v.paid, 0);

    return {
      ...base,
      title: 'Flat-wise Collection Report',
      headers: ['Flat', 'Billed (INR)', 'Collected (INR)', 'Balance Due (INR)', 'Status'],
      rows: sorted.map(([flat, v]) => {
        const bal = Math.max(0, v.billed - v.paid);
        return [
          flat,
          Number(v.billed.toFixed(2)),
          Number(v.paid.toFixed(2)),
          Number(bal.toFixed(2)),
          bal <= 0.01 ? 'SETTLED' : 'PENDING',
        ];
      }),
      summary: [
        { label: 'Flats', value: String(sorted.length) },
        { label: 'Total Billed', value: `INR ${totalBilled.toFixed(2)}` },
        { label: 'Total Collected', value: `INR ${totalPaid.toFixed(2)}` },
      ],
    };
  }

  if (key === 'income_expense') {
    const [payRows, expRows] = await Promise.all([
      db
        .select({
          ref: payments.receiptNumber,
          desc: units.flatNumber,
          amount: payments.amount,
          date: payments.paidAt,
          mode: payments.method,
        })
        .from(payments)
        .innerJoin(units, eq(payments.unitId, units.id)),
      db.select().from(societyExpenses),
    ]);

    const combined: (string | number)[][] = [];
    let income = 0;
    let expense = 0;

    for (const p of payRows) {
      if (!inRange(p.date, start, end)) continue;
      income += Number(p.amount);
      combined.push([fmtDate(p.date), 'INCOME', p.ref, `Flat ${p.desc} (${p.mode.toUpperCase()})`, Number(p.amount), 0]);
    }
    for (const e of expRows) {
      if (!inRange(e.expenseDate, start, end)) continue;
      expense += Number(e.amount);
      combined.push([String(e.expenseDate), 'EXPENSE', e.voucherNumber, `${e.vendorName} — ${e.category}`, 0, Number(e.amount)]);
    }
    combined.sort((a, b) => String(b[0]).localeCompare(String(a[0])));

    return {
      ...base,
      title: 'Income & Expense Report',
      headers: ['Date', 'Type', 'Ref / Voucher', 'Particulars', 'Income (INR)', 'Expense (INR)'],
      rows: combined,
      summary: [
        { label: 'Total Income', value: `INR ${income.toFixed(2)}` },
        { label: 'Total Expense', value: `INR ${expense.toFixed(2)}` },
        { label: 'Net Surplus', value: `INR ${(income - expense).toFixed(2)}` },
      ],
    };
  }

  if (key === 'bank_reconciliation') {
    const all = await db
      .select({
        receiptNumber: payments.receiptNumber,
        flatNumber: units.flatNumber,
        method: payments.method,
        transactionRef: payments.transactionRef,
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .innerJoin(units, eq(payments.unitId, units.id))
      .orderBy(desc(payments.paidAt));

    const filtered = all.filter((r) => inRange(r.paidAt, start, end));
    const cleared = filtered.filter((r) => ['upi', 'card', 'netbanking'].includes(r.method));
    const clearedSum = cleared.reduce((s, r) => s + Number(r.amount), 0);
    const pendingSum = filtered.reduce((s, r) => s + Number(r.amount), 0) - clearedSum;

    return {
      ...base,
      title: 'Bank Reconciliation Report',
      headers: ['Date', 'Receipt #', 'Flat', 'Mode', 'UTR / Ref', 'Amount (INR)', 'Bank Status'],
      rows: filtered.map((r) => {
        const isDigital = ['upi', 'card', 'netbanking'].includes(r.method);
        return [
          fmtDate(r.paidAt),
          r.receiptNumber,
          r.flatNumber,
          r.method.toUpperCase(),
          r.transactionRef || '—',
          Number(r.amount),
          isDigital ? 'RECONCILED' : 'PENDING DEPOSIT',
        ];
      }),
      summary: [
        { label: 'Reconciled (Bank)', value: `INR ${clearedSum.toFixed(2)}` },
        { label: 'Cash/Cheque Pending', value: `INR ${pendingSum.toFixed(2)}` },
      ],
    };
  }

  if (key === 'complaints') {
    const all = await db
      .select({
        ticketNumber: helpdeskTickets.ticketNumber,
        flatNumber: units.flatNumber,
        category: helpdeskTickets.category,
        priority: helpdeskTickets.priority,
        title: helpdeskTickets.title,
        assignedTo: helpdeskTickets.assignedTo,
        status: helpdeskTickets.status,
        createdAt: helpdeskTickets.createdAt,
      })
      .from(helpdeskTickets)
      .innerJoin(units, eq(helpdeskTickets.unitId, units.id))
      .orderBy(desc(helpdeskTickets.createdAt));

    const filtered = all.filter((r) => inRange(r.createdAt, start, end));
    const resolved = filtered.filter((r) => r.status === 'resolved' || r.status === 'closed').length;
    return {
      ...base,
      title: 'Complaint & Helpdesk Report',
      headers: ['Ticket #', 'Flat', 'Category', 'Priority', 'Title', 'Assigned To', 'Status', 'Created'],
      rows: filtered.map((r) => [
        r.ticketNumber,
        r.flatNumber,
        r.category,
        r.priority.toUpperCase(),
        r.title,
        r.assignedTo || 'Unassigned',
        r.status.toUpperCase(),
        fmtDate(r.createdAt),
      ]),
      summary: [
        { label: 'Total Tickets', value: String(filtered.length) },
        { label: 'Resolved/Closed', value: String(resolved) },
      ],
    };
  }

  if (key === 'visitors') {
    const all = await db
      .select({
        visitorName: visitorLogs.visitorName,
        visitorPhone: visitorLogs.visitorPhone,
        flatNumber: units.flatNumber,
        purpose: visitorLogs.purpose,
        vehiclePlate: visitorLogs.vehiclePlate,
        entryTime: visitorLogs.entryTime,
        exitTime: visitorLogs.exitTime,
        status: visitorLogs.status,
      })
      .from(visitorLogs)
      .innerJoin(units, eq(visitorLogs.unitId, units.id))
      .orderBy(desc(visitorLogs.entryTime));

    const filtered = all.filter((r) => inRange(r.entryTime, start, end));
    const inside = filtered.filter((r) => r.status === 'inside').length;
    return {
      ...base,
      title: 'Visitor & Gate Security Report',
      headers: ['Visitor', 'Phone', 'Flat', 'Purpose', 'Vehicle', 'Entry', 'Exit', 'Status'],
      rows: filtered.map((r) => [
        r.visitorName,
        r.visitorPhone,
        r.flatNumber,
        r.purpose,
        r.vehiclePlate || '—',
        r.entryTime.toISOString().slice(0, 16).replace('T', ' '),
        r.exitTime ? r.exitTime.toISOString().slice(0, 16).replace('T', ' ') : '—',
        r.status.toUpperCase(),
      ]),
      summary: [
        { label: 'Total Entries', value: String(filtered.length) },
        { label: 'Still Inside', value: String(inside) },
      ],
    };
  }

  if (key === 'staff_attendance') {
    const all = await db
      .select({
        fullName: dailyStaff.fullName,
        role: dailyStaff.role,
        passCode: dailyStaff.passCode,
        entryTime: staffAttendance.entryTime,
        exitTime: staffAttendance.exitTime,
        status: staffAttendance.status,
        notes: staffAttendance.notes,
      })
      .from(staffAttendance)
      .innerJoin(dailyStaff, eq(staffAttendance.staffId, dailyStaff.id))
      .orderBy(desc(staffAttendance.entryTime));

    const filtered = all.filter((r) => inRange(r.entryTime, start, end));
    return {
      ...base,
      title: 'Staff Attendance Report',
      headers: ['Staff Name', 'Role', 'Pass Code', 'Entry Time', 'Exit Time', 'Status', 'Notes'],
      rows: filtered.map((r) => [
        r.fullName,
        r.role,
        r.passCode,
        r.entryTime.toISOString().slice(0, 16).replace('T', ' '),
        r.exitTime ? r.exitTime.toISOString().slice(0, 16).replace('T', ' ') : '—',
        r.status.toUpperCase(),
        r.notes || '—',
      ]),
      summary: [
        { label: 'Attendance Logs', value: String(filtered.length) },
        { label: 'Currently Inside', value: String(filtered.filter((r) => r.status === 'inside').length) },
      ],
    };
  }

  if (key === 'vendor_payments') {
    const [vpRows, expRows] = await Promise.all([
      db
        .select({
          voucherNumber: vendorPayments.voucherNumber,
          billNumber: vendorBills.billNumber,
          category: vendorBills.category,
          vendorName: vendors.name,
          method: vendorPayments.paymentMethod,
          referenceNo: vendorPayments.referenceNo,
          amount: vendorPayments.amount,
          paymentDate: vendorPayments.paymentDate,
        })
        .from(vendorPayments)
        .innerJoin(vendorBills, eq(vendorPayments.billId, vendorBills.id))
        .innerJoin(vendors, eq(vendorPayments.vendorId, vendors.id))
        .orderBy(desc(vendorPayments.paymentDate)),
      db.select().from(societyExpenses).orderBy(desc(societyExpenses.expenseDate)),
    ]);

    const vpVouchers = new Set(vpRows.map((v) => v.voucherNumber));
    const filteredVp = vpRows.filter((r) => inRange(r.paymentDate, start, end));
    const filteredExp = expRows.filter(
      (r) => !vpVouchers.has(r.voucherNumber) && inRange(r.expenseDate, start, end)
    );

    const rows: (string | number)[][] = [
      ...filteredVp.map((r) => [
        r.voucherNumber,
        r.billNumber,
        r.category,
        r.vendorName,
        `${r.method.toUpperCase()}${r.referenceNo ? ` (${r.referenceNo})` : ''}`,
        Number(r.amount),
        String(r.paymentDate),
        'PAID',
      ]),
      ...filteredExp.map((r) => [
        r.voucherNumber,
        r.invoiceRef || 'DIRECT-EXP',
        r.category,
        r.vendorName,
        r.description,
        Number(r.amount),
        String(r.expenseDate),
        r.status.toUpperCase(),
      ]),
    ];

    const total =
      filteredVp.reduce((s, r) => s + Number(r.amount), 0) +
      filteredExp.reduce((s, r) => s + Number(r.amount), 0);

    return {
      ...base,
      title: 'Vendor Payment Report',
      headers: ['Voucher #', 'Bill / Ref #', 'Category', 'Vendor', 'Mode / Details', 'Amount (INR)', 'Date', 'Status'],
      rows,
      summary: [
        { label: 'Vendor Payouts', value: String(filteredVp.length) },
        { label: 'Direct Expenses', value: String(filteredExp.length) },
        { label: 'Total Outflow', value: `INR ${total.toFixed(2)}` },
      ],
    };
  }

  // amenity_bookings
  const all = await db
    .select({
      amenityName: amenities.name,
      flatNumber: units.flatNumber,
      bookedBy: users.name,
      bookingDate: amenityBookings.bookingDate,
      startTime: amenityBookings.startTime,
      endTime: amenityBookings.endTime,
      amount: amenityBookings.amount,
      status: amenityBookings.status,
    })
    .from(amenityBookings)
    .innerJoin(amenities, eq(amenityBookings.amenityId, amenities.id))
    .innerJoin(units, eq(amenityBookings.unitId, units.id))
    .innerJoin(users, eq(amenityBookings.bookedByUserId, users.id))
    .orderBy(desc(amenityBookings.bookingDate));

  const filtered = all.filter((r) => inRange(r.bookingDate, start, end));
  const total = filtered.reduce((s, r) => s + Number(r.amount), 0);
  return {
    ...base,
    title: 'Amenity Booking Report',
    headers: ['Amenity', 'Flat', 'Booked By', 'Date', 'Slot', 'Amount (INR)', 'Status'],
    rows: filtered.map((r) => [
      r.amenityName,
      r.flatNumber,
      r.bookedBy,
      String(r.bookingDate),
      `${r.startTime}-${r.endTime}`,
      Number(r.amount),
      r.status.toUpperCase(),
    ]),
    summary: [
      { label: 'Bookings', value: String(filtered.length) },
      { label: 'Total Revenue', value: `INR ${total.toFixed(2)}` },
    ],
  };
}

// ==================== EXPORT WRITERS (CSV / XLSX / PDF) ====================

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function writeReportCsv(report: ReportResult): { fileName: string; filePath: string } {
  const fileName = `${report.key}-${report.from}-to-${report.to}-${Date.now()}.csv`;
  const filePath = path.join(env.exportDir, fileName);
  const lines = [
    [`${env.societyName} — ${report.title}`, `Range: ${report.dateRangeLabel} (${report.from} to ${report.to})`].map(escapeCsvCell).join(','),
    [],
    report.headers.map(escapeCsvCell).join(','),
    ...report.rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  fs.writeFileSync(filePath, lines.join('\r\n'), 'utf8');
  return { fileName, filePath };
}

export async function writeReportExcel(report: ReportResult): Promise<{ fileName: string; filePath: string }> {
  const fileName = `${report.key}-${report.from}-to-${report.to}-${Date.now()}.xlsx`;
  const filePath = path.join(env.exportDir, fileName);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'SocietyMitra';
  const ws = wb.addWorksheet(report.title.slice(0, 30));

  ws.mergeCells(1, 1, 1, report.headers.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `${env.societyName} — ${report.title}`;
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF065F46' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, report.headers.length);
  ws.getCell(2, 1).value = `Period: ${report.dateRangeLabel} (${report.from} to ${report.to}) | ${report.summary.map((s) => `${s.label}: ${s.value}`).join(' • ')}`;
  ws.getCell(2, 1).font = { italic: true, size: 10, color: { argb: 'FF334155' } };

  const headerRow = ws.addRow(report.headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  for (const r of report.rows) {
    ws.addRow(r);
  }

  ws.columns.forEach((col) => {
    col.width = 20;
  });

  await wb.xlsx.writeFile(filePath);
  return { fileName, filePath };
}

export async function writeReportPdf(report: ReportResult): Promise<{ fileName: string; filePath: string }> {
  const fileName = `${report.key}-${report.from}-to-${report.to}-${Date.now()}.pdf`;
  const filePath = path.join(env.exportDir, fileName);

  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 36, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    // Header bar
    doc.rect(0, 0, doc.page.width, 64).fill('#065f46');
    doc.fillColor('#ffffff').fontSize(18).font('Helvetica-Bold').text(`SocietyMitra — ${report.title}`, 36, 18);
    doc.fontSize(9).font('Helvetica').text(`${env.societyName}  |  Period: ${report.dateRangeLabel} (${report.from} to ${report.to})`, 36, 42);

    // Summary pills
    let y = 82;
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold');
    doc.text(report.summary.map((s) => `${s.label}: ${s.value}`).join('     •     '), 36, y);
    y += 24;

    const tableWidth = doc.page.width - 72;
    const colWidth = tableWidth / report.headers.length;

    // Table Header
    doc.rect(36, y, tableWidth, 22).fill('#0f172a');
    doc.fillColor('#ffffff').fontSize(8).font('Helvetica-Bold');
    report.headers.forEach((h, idx) => {
      doc.text(String(h), 40 + idx * colWidth, y + 7, { width: colWidth - 6, lineBreak: false, ellipsis: true });
    });
    y += 22;

    // Rows (limit cleanly to keep PDF snappy)
    doc.font('Helvetica').fontSize(7.5);
    const maxRows = Math.min(report.rows.length, 250);
    for (let i = 0; i < maxRows; i++) {
      if (y > doc.page.height - 48) {
        doc.addPage();
        y = 36;
      }
      if (i % 2 === 1) {
        doc.rect(36, y, tableWidth, 18).fill('#f1f5f9');
      }
      doc.fillColor('#1e293b');
      report.rows[i].forEach((val, idx) => {
        doc.text(String(val ?? '—'), 40 + idx * colWidth, y + 5, { width: colWidth - 6, lineBreak: false, ellipsis: true });
      });
      y += 18;
    }

    if (report.rows.length > maxRows) {
      doc.fillColor('#64748b').fontSize(8).text(`... showing first ${maxRows} of ${report.rows.length} rows. Use Excel/CSV for full dataset.`, 36, y + 8);
    }

    doc.end();
    stream.on('finish', () => resolve());
    stream.on('error', reject);
  });

  return { fileName, filePath };
}
