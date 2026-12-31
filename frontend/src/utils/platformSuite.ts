import { escapeCsvField } from './kycCsv';

// ============================================================
// 15. DOCUMENT MANAGEMENT — CATEGORIES, RBAC & FILE SAFETY
// ============================================================

export interface DocCategoryDef {
  key: string;
  label: string;
}

export const DOCUMENT_CATEGORIES: DocCategoryDef[] = [
  { key: 'registration', label: 'Society Registration Certificate' },
  { key: 'rwa', label: 'RWA Documents' },
  { key: 'meeting_minutes', label: 'Meeting Minutes' },
  { key: 'legal', label: 'Legal Documents' },
  { key: 'noc', label: 'NOC' },
  { key: 'insurance', label: 'Insurance Documents' },
  { key: 'vendor_contract', label: 'Vendor Contracts' },
  { key: 'financial', label: 'Financial Statements' },
  { key: 'policy', label: 'Society Policies' },
  { key: 'resident_doc', label: 'Resident Documents' },
];

export const DOC_CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  DOCUMENT_CATEGORIES.map((c) => [c.key, c.label])
);

export type DocVisibility = 'all' | 'committee' | 'admin_only' | 'resident_only';

export const DOC_VISIBILITY_LABEL: Record<DocVisibility, string> = {
  all: 'All Residents',
  committee: 'Committee Only',
  admin_only: 'Admin Only',
  resident_only: 'Resident Specific',
};

export function canAccessDocument(
  visibility: string | undefined,
  role: string | undefined,
  ownerEmail?: string | null,
  currentEmail?: string | null
): boolean {
  const vis = (visibility || 'all').toLowerCase();
  const r = (role || 'resident').toLowerCase();
  if (r === 'super_admin' || r === 'admin') return true;
  if (vis === 'all') return true;
  if (vis === 'committee') return r === 'secretary' || r === 'treasurer' || r === 'committee';
  if (vis === 'resident_only') {
    if (!ownerEmail) return r === 'resident';
    return Boolean(currentEmail && ownerEmail.toLowerCase() === currentEmail.toLowerCase());
  }
  return false;
}

const ALLOWED_DOC_EXT = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'csv',
  'txt',
  'doc',
  'docx',
  'xls',
  'xlsx',
]);

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateUploadFile(file: { name: string; size: number; type?: string }): {
  valid: boolean;
  error?: string;
} {
  if (!file || !file.name) return { valid: false, error: 'Please select a file.' };
  const parts = file.name.toLowerCase().split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1] : '';
  if (!ALLOWED_DOC_EXT.has(ext)) {
    return {
      valid: false,
      error: `File type ".${ext || 'unknown'}" is not permitted. Allowed: PDF, PNG, JPG, WEBP, DOC/DOCX, XLS/XLSX, CSV, TXT.`,
    };
  }
  if (file.size <= 0) return { valid: false, error: 'File appears to be empty.' };
  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: 'File exceeds the 10 MB secure upload limit.' };
  }
  return { valid: true };
}

export function isSafeDocumentUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed === '#' || trimmed.startsWith('#')) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// ============================================================
// 16. MEETINGS, EVENTS & ELECTIONS
// ============================================================

export const MEETING_TYPES = [
  { key: 'agm', label: 'AGM' },
  { key: 'sgm', label: 'SGM' },
  { key: 'committee', label: 'Committee' },
  { key: 'election', label: 'Election' },
  { key: 'event', label: 'Society Event' },
  { key: 'festival', label: 'Festival' },
] as const;

export const RESOLUTION_STATUSES = [
  { key: 'pending', label: 'Pending' },
  { key: 'passed', label: 'Passed' },
  { key: 'implemented', label: 'Implemented' },
  { key: 'deferred', label: 'Deferred' },
] as const;

export function buildMeetingInviteText(meeting: {
  title: string;
  meetingType: string;
  meetingDate: string;
  startTime: string;
  venue: string;
  agenda: string;
}): string {
  return [
    `Society Mitra — Official Invitation (${meeting.meetingType.toUpperCase()})`,
    `Title: ${meeting.title}`,
    `Date & Time: ${meeting.meetingDate} at ${meeting.startTime}`,
    `Venue: ${meeting.venue}`,
    '',
    'Agenda:',
    meeting.agenda,
  ].join('\n');
}

// ============================================================
// 17. REPORTS & ANALYTICS — DATE PRESETS, BUILDERS & EXPORTS
// ============================================================

export interface ReportDateRange {
  preset: string;
  label: string;
  from: string; // YYYY-MM-DD
  to: string; // YYYY-MM-DD
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveReportDateRange(
  preset: string,
  customFrom?: string,
  customTo?: string,
  nowInput?: Date
): ReportDateRange {
  const now = nowInput ? new Date(nowInput) : new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'today': {
      const s = toIsoDate(today);
      return { preset, label: 'Today', from: s, to: s };
    }
    case 'yesterday': {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const s = toIsoDate(y);
      return { preset, label: 'Yesterday', from: s, to: s };
    }
    case 'this_week': {
      const day = today.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const start = new Date(today);
      start.setDate(today.getDate() - diff);
      return { preset, label: 'This Week', from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'last_month': {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return { preset, label: 'Last Month', from: toIsoDate(start), to: toIsoDate(end) };
    }
    case 'this_year': {
      const start = new Date(today.getFullYear(), 0, 1);
      return { preset, label: 'This Year', from: toIsoDate(start), to: toIsoDate(today) };
    }
    case 'custom': {
      const f = customFrom && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1));
      const t = customTo && /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : toIsoDate(today);
      return { preset: 'custom', label: 'Custom Range', from: f <= t ? f : t, to: f <= t ? t : f };
    }
    case 'this_month':
    default: {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { preset: 'this_month', label: 'This Month', from: toIsoDate(start), to: toIsoDate(today) };
    }
  }
}

export function isInDateRange(rawDate: unknown, from: string, to: string): boolean {
  if (!rawDate) return true;
  const s = String(rawDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return true;
  return s >= from && s <= to;
}

export interface BuiltReport {
  key: string;
  title: string;
  dateRangeLabel: string;
  from: string;
  to: string;
  headers: string[];
  rows: (string | number)[][];
  summary: { label: string; value: string }[];
}

export interface ReportSources {
  invoices: Record<string, any>[];
  payments: Record<string, any>[];
  expenses: Record<string, any>[];
  tickets: Record<string, any>[];
  visitorLogs: Record<string, any>[];
  staffAttendance: Record<string, any>[];
  vendorPayments: Record<string, any>[];
  amenityBookings: Record<string, any>[];
  units: Record<string, any>[];
}

function fmtMoney(n: number): string {
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export const REPORT_TITLES: Record<string, string> = {
  maintenance_collection: 'Maintenance Collection Report',
  outstanding_payments: 'Outstanding Payment Report',
  flat_wise_collection: 'Flat-wise Collection Report',
  income_expense: 'Income & Expense Report',
  bank_reconciliation: 'Bank Reconciliation Report',
  complaints: 'Complaint Report',
  visitors: 'Visitor Report',
  staff_attendance: 'Staff Attendance Report',
  vendor_payments: 'Vendor Payment Report',
  amenity_bookings: 'Amenity Booking Report',
};

export function buildReportData(
  key: string,
  range: ReportDateRange,
  src: ReportSources
): BuiltReport {
  const title = REPORT_TITLES[key] || 'Society Report';
  const unitMap = new Map<number, string>();
  for (const u of src.units) {
    unitMap.set(Number(u.id), String(u.flatNumber || u.number || `Flat #${u.id}`));
  }
  const flatOf = (r: Record<string, any>) =>
    String(r.flatNumber || unitMap.get(Number(r.unitId)) || (r.unitId ? `Flat #${r.unitId}` : '—'));

  switch (key) {
    case 'outstanding_payments': {
      const filtered = src.invoices.filter(
        (i) =>
          String(i.status || '').toLowerCase() !== 'paid' &&
          String(i.status || '').toLowerCase() !== 'waived' &&
          isInDateRange(i.dueDate || i.createdAt, range.from, range.to)
      );
      const totalDue = filtered.reduce((s, i) => s + Number(i.totalAmount || i.amount || 0), 0);
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Invoice #', 'Flat', 'Billing Period', 'Due Date', 'Amount (INR)', 'Status'],
        rows: filtered.map((i) => [
          i.invoiceNumber || `INV-${i.id}`,
          flatOf(i),
          i.billingPeriod || '—',
          String(i.dueDate || '').slice(0, 10) || '—',
          Number(i.totalAmount || i.amount || 0),
          String(i.status || 'unpaid').toUpperCase(),
        ]),
        summary: [
          { label: 'Pending Invoices', value: String(filtered.length) },
          { label: 'Total Outstanding', value: fmtMoney(totalDue) },
        ],
      };
    }

    case 'flat_wise_collection': {
      const byFlat = new Map<string, { billed: number; paid: number; count: number }>();
      for (const i of src.invoices) {
        if (!isInDateRange(i.dueDate || i.createdAt, range.from, range.to)) continue;
        const f = flatOf(i);
        const cur = byFlat.get(f) || { billed: 0, paid: 0, count: 0 };
        const amt = Number(i.totalAmount || i.amount || 0);
        cur.billed += amt;
        cur.count += 1;
        if (String(i.status || '').toLowerCase() === 'paid') cur.paid += amt;
        byFlat.set(f, cur);
      }
      const entries = Array.from(byFlat.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      const totalBilled = entries.reduce((s, [, v]) => s + v.billed, 0);
      const totalPaid = entries.reduce((s, [, v]) => s + v.paid, 0);
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Flat', 'Invoices', 'Billed (INR)', 'Collected (INR)', 'Balance (INR)', 'Rate %'],
        rows: entries.map(([flat, v]) => [
          flat,
          v.count,
          Number(v.billed.toFixed(2)),
          Number(v.paid.toFixed(2)),
          Number((v.billed - v.paid).toFixed(2)),
          v.billed > 0 ? Math.round((v.paid / v.billed) * 100) : 0,
        ]),
        summary: [
          { label: 'Total Billed', value: fmtMoney(totalBilled) },
          { label: 'Collected', value: fmtMoney(totalPaid) },
          { label: 'Collection Rate', value: `${totalBilled > 0 ? Math.round((totalPaid / totalBilled) * 100) : 0}%` },
        ],
      };
    }

    case 'income_expense': {
      const incRows: (string | number)[][] = src.payments
        .filter((p) => isInDateRange(p.paidAt || p.createdAt, range.from, range.to))
        .map((p) => [
          String(p.paidAt || p.createdAt || '').slice(0, 10) || '—',
          'Income',
          p.category || 'Maintenance Collection',
          p.receiptNumber || `REC-${p.id}`,
          Number(p.amount || 0),
          0,
        ]);
      const expRows: (string | number)[][] = src.expenses
        .filter((e) => isInDateRange(e.expenseDate || e.createdAt, range.from, range.to))
        .map((e) => [
          String(e.expenseDate || e.createdAt || '').slice(0, 10) || '—',
          'Expense',
          e.category || 'Operations',
          e.title || e.description || `EXP-${e.id}`,
          0,
          Number(e.amount || 0),
        ]);
      const rows = [...incRows, ...expRows].sort((a, b) => String(b[0]).localeCompare(String(a[0])));
      const income = incRows.reduce((s, r) => s + Number(r[4]), 0);
      const expense = expRows.reduce((s, r) => s + Number(r[5]), 0);
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Date', 'Type', 'Category', 'Reference', 'Income (INR)', 'Expense (INR)'],
        rows,
        summary: [
          { label: 'Total Income', value: fmtMoney(income) },
          { label: 'Total Expense', value: fmtMoney(expense) },
          { label: 'Net Surplus', value: fmtMoney(income - expense) },
        ],
      };
    }

    case 'bank_reconciliation': {
      const filtered = src.payments.filter((p) => isInDateRange(p.paidAt || p.createdAt, range.from, range.to));
      const matchedTotal = filtered.reduce((s, p) => s + Number(p.amount || 0), 0);
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Date', 'Receipt #', 'Method', 'Transaction Ref', 'Amount (INR)', 'Reconciled'],
        rows: filtered.map((p) => [
          String(p.paidAt || p.createdAt || '').slice(0, 10) || '—',
          p.receiptNumber || `REC-${p.id}`,
          String(p.method || 'upi').toUpperCase(),
          p.transactionRef || p.reference || '—',
          Number(p.amount || 0),
          p.transactionRef || p.method === 'upi' || p.method === 'razorpay' ? 'Matched' : 'Review',
        ]),
        summary: [
          { label: 'Entries', value: String(filtered.length) },
          { label: 'Bank Total', value: fmtMoney(matchedTotal) },
        ],
      };
    }

    case 'complaints': {
      const filtered = src.tickets.filter((t) => isInDateRange(t.createdAt, range.from, range.to));
      const openCount = filtered.filter((t) => !['resolved', 'closed'].includes(String(t.status || '').toLowerCase())).length;
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Ticket #', 'Date', 'Flat', 'Category', 'Title', 'Priority', 'Status'],
        rows: filtered.map((t) => [
          `TK-${t.id}`,
          String(t.createdAt || '').slice(0, 10) || '—',
          flatOf(t),
          t.category || 'General',
          t.title || t.subject || '—',
          String(t.priority || 'medium').toUpperCase(),
          String(t.status || 'open').toUpperCase(),
        ]),
        summary: [
          { label: 'Total', value: String(filtered.length) },
          { label: 'Open', value: String(openCount) },
          { label: 'Resolved', value: String(filtered.length - openCount) },
        ],
      };
    }

    case 'visitors': {
      const filtered = src.visitorLogs.filter((v) => isInDateRange(v.entryAt || v.createdAt, range.from, range.to));
      const inside = filtered.filter((v) => !v.exitAt && String(v.status || '') !== 'exited').length;
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Visitor Name', 'Type', 'Flat', 'Entry Time', 'Exit Time', 'Status'],
        rows: filtered.map((v) => [
          v.visitorName || v.name || 'Guest',
          v.visitorType || v.purpose || 'Guest',
          flatOf(v),
          String(v.entryAt || v.createdAt || '').slice(0, 16).replace('T', ' ') || '—',
          v.exitAt ? String(v.exitAt).slice(0, 16).replace('T', ' ') : 'Inside',
          String(v.status || (v.exitAt ? 'exited' : 'inside')).toUpperCase(),
        ]),
        summary: [
          { label: 'Total Visitors', value: String(filtered.length) },
          { label: 'Currently Inside', value: String(inside) },
        ],
      };
    }

    case 'staff_attendance': {
      const filtered = src.staffAttendance.filter((a) => isInDateRange(a.checkInAt || a.date || a.createdAt, range.from, range.to));
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Date', 'Staff Name', 'Role', 'Check In', 'Check Out', 'Status'],
        rows: filtered.map((a) => [
          String(a.date || a.checkInAt || a.createdAt || '').slice(0, 10) || '—',
          a.staffName || a.name || `Staff #${a.staffId || a.id}`,
          a.role || a.category || 'Housekeeping',
          a.checkInAt ? String(a.checkInAt).slice(11, 16) : '—',
          a.checkOutAt ? String(a.checkOutAt).slice(11, 16) : 'On Duty',
          String(a.status || 'present').toUpperCase(),
        ]),
        summary: [{ label: 'Attendance Logs', value: String(filtered.length) }],
      };
    }

    case 'vendor_payments': {
      const filtered = src.vendorPayments.filter((p) => isInDateRange(p.paymentDate || p.createdAt, range.from, range.to));
      const total = filtered.reduce((s, p) => s + Number(p.amount || 0), 0);
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Voucher #', 'Date', 'Vendor ID', 'Bill ID', 'Method', 'Amount (INR)'],
        rows: filtered.map((p) => [
          p.voucherNumber || `VP-${p.id}`,
          String(p.paymentDate || p.createdAt || '').slice(0, 10) || '—',
          p.vendorName || `#${p.vendorId || '—'}`,
          p.billId ? `#${p.billId}` : '—',
          String(p.paymentMethod || 'neft').toUpperCase(),
          Number(p.amount || 0),
        ]),
        summary: [
          { label: 'Vouchers', value: String(filtered.length) },
          { label: 'Total Paid', value: fmtMoney(total) },
        ],
      };
    }

    case 'amenity_bookings': {
      const filtered = src.amenityBookings.filter((b) => isInDateRange(b.bookingDate || b.createdAt, range.from, range.to));
      return {
        key,
        title,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Booking #', 'Amenity', 'Resident / Flat', 'Date', 'Time Slot', 'Status'],
        rows: filtered.map((b) => [
          `BK-${b.id}`,
          b.amenityName || `Amenity #${b.amenityId || '—'}`,
          b.bookedByName || flatOf(b),
          String(b.bookingDate || b.createdAt || '').slice(0, 10) || '—',
          b.slotLabel || `${b.startTime || ''} - ${b.endTime || ''}`.trim() || '—',
          String(b.status || 'confirmed').toUpperCase(),
        ]),
        summary: [{ label: 'Bookings', value: String(filtered.length) }],
      };
    }

    case 'maintenance_collection':
    default: {
      const filtered = src.payments.filter((p) => isInDateRange(p.paidAt || p.createdAt, range.from, range.to));
      const collected = filtered.reduce((s, p) => s + Number(p.amount || 0), 0);
      return {
        key: 'maintenance_collection',
        title: REPORT_TITLES.maintenance_collection,
        dateRangeLabel: range.label,
        from: range.from,
        to: range.to,
        headers: ['Date', 'Receipt #', 'Flat', 'Method', 'Reference', 'Amount (INR)'],
        rows: filtered.map((p) => [
          String(p.paidAt || p.createdAt || '').slice(0, 10) || '—',
          p.receiptNumber || `REC-${p.id}`,
          flatOf(p),
          String(p.method || 'upi').toUpperCase(),
          p.transactionRef || p.reference || '—',
          Number(p.amount || 0),
        ]),
        summary: [
          { label: 'Receipts', value: String(filtered.length) },
          { label: 'Total Collected', value: fmtMoney(collected) },
        ],
      };
    }
  }
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function reportToCsv(report: BuiltReport): string {
  const lines = [
    report.headers.map(escapeCsvField).join(','),
    ...report.rows.map((r) => r.map(escapeCsvField).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n');
}

export function reportToExcelXml(report: BuiltReport): string {
  const headerCells = report.headers
    .map((h) => `<Cell><Data ss:Type="String">${escapeHtml(h)}</Data></Cell>`)
    .join('');
  const bodyRows = report.rows
    .map(
      (r) =>
        `<Row>${r
          .map((val) => {
            const isNum = typeof val === 'number' && Number.isFinite(val);
            return `<Cell><Data ss:Type="${isNum ? 'Number' : 'String'}">${escapeHtml(val)}</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="${escapeHtml(report.title.slice(0, 31))}">
  <Table>
   <Row>${headerCells}</Row>
   ${bodyRows}
  </Table>
 </Worksheet>
</Workbook>`;
}

export function reportToPrintableHtml(report: BuiltReport): string {
  const summaryHtml = report.summary
    .map(
      (s) =>
        `<div style="padding:8px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#f8fafc;">
          <div style="font-size:10px;color:#475569;text-transform:uppercase;">${escapeHtml(s.label)}</div>
          <div style="font-size:14px;font-weight:700;color:#0f172a;">${escapeHtml(s.value)}</div>
        </div>`
    )
    .join('');
  const thead = report.headers
    .map(
      (h) =>
        `<th style="text-align:left;padding:8px;border-bottom:2px solid #0f172a;font-size:11px;background:#f1f5f9;">${escapeHtml(
          h
        )}</th>`
    )
    .join('');
  const tbody = report.rows
    .map(
      (r) =>
        `<tr>${r
          .map(
            (val) =>
              `<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;">${escapeHtml(
                val === '' || val === null || val === undefined ? '—' : val
              )}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.title)} — Society Mitra</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a;">
  <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0f2747;padding-bottom:12px;margin-bottom:16px;">
    <div>
      <div style="font-size:11px;font-weight:700;color:#059669;text-transform:uppercase;letter-spacing:0.08em;">Society Mitra · Smart Living. Simple Management.</div>
      <h1 style="margin:4px 0 0;font-size:20px;color:#0f2747;">${escapeHtml(report.title)}</h1>
    </div>
    <div style="text-align:right;font-size:11px;color:#475569;">
      Period: ${escapeHtml(report.dateRangeLabel)}<br />
      ${escapeHtml(report.from)} to ${escapeHtml(report.to)}
    </div>
  </div>
  <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px;">${summaryHtml}</div>
  <table style="width:100%;border-collapse:collapse;">
    <thead><tr>${thead}</tr></thead>
    <tbody>${tbody || `<tr><td colspan="${report.headers.length}" style="padding:16px;text-align:center;color:#64748b;">No records found</td></tr>`}</tbody>
  </table>
</body>
</html>`;
}

// ============================================================
// 18. SAAS SUBSCRIPTION — GST INVOICE & EXPIRY ALERTS
// ============================================================

export interface GstBreakdown {
  subtotal: number;
  discount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  gstTotal: number;
  grandTotal: number;
}

export function calculateSubscriptionGst(monthlyPrice: number, months: number): GstBreakdown {
  const safeMonthly = Math.max(0, Number(monthlyPrice || 0));
  const safeMonths = Math.max(1, Math.round(Number(months || 1)));
  const subtotal = safeMonthly * safeMonths;
  // 15% annual discount for 12-month billing
  const discount = safeMonths >= 12 ? Math.round(subtotal * 0.15 * 100) / 100 : 0;
  const taxableValue = Math.round((subtotal - discount) * 100) / 100;
  const cgst = Math.round(taxableValue * 0.09 * 100) / 100;
  const sgst = Math.round(taxableValue * 0.09 * 100) / 100;
  const gstTotal = Math.round((cgst + sgst) * 100) / 100;
  const grandTotal = Math.round((taxableValue + gstTotal) * 100) / 100;
  return { subtotal, discount, taxableValue, cgst, sgst, gstTotal, grandTotal };
}

export function getExpiryNotice(
  renewalDate: string | null | undefined,
  nowInput?: Date
): { level: 'none' | 'soon' | 'expired'; daysRemaining: number | null; message: string | null } {
  if (!renewalDate) return { level: 'none', daysRemaining: null, message: null };
  const target = new Date(renewalDate);
  if (Number.isNaN(target.getTime())) return { level: 'none', daysRemaining: null, message: null };
  const now = nowInput ? new Date(nowInput) : new Date();
  const diffMs = target.getTime() - now.getTime();
  const daysRemaining = Math.ceil(diffMs / 86400000);
  if (daysRemaining < 0) {
    return {
      level: 'expired',
      daysRemaining,
      message: `Subscription expired ${Math.abs(daysRemaining)} day${Math.abs(daysRemaining) === 1 ? '' : 's'} ago. Renew now to avoid interruption.`,
    };
  }
  if (daysRemaining <= 15) {
    return {
      level: 'soon',
      daysRemaining,
      message: `Subscription renews in ${daysRemaining} day${daysRemaining === 1 ? '' : 's'}. Renew early to lock in continuous access.`,
    };
  }
  return { level: 'none', daysRemaining, message: null };
}

// ============================================================
// 20. SECURITY & DATA PROTECTION — SECRET REDACTION
// ============================================================

const SENSITIVE_KEY_RE = /(password|passhash|secret|token|apikey|api_key|keysecret|privatekey|authorization|aadhaar|pan)/i;

export function redactSensitiveFields<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveFields(item)) as unknown as T;
  }
  if (input && typeof input === 'object' && !(input instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveFields(v);
      }
    }
    return out as T;
  }
  return input;
}
