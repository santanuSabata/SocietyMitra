import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOCUMENT_CATEGORIES,
  buildMeetingInviteText,
  buildReportData,
  calculateSubscriptionGst,
  canAccessDocument,
  escapeHtml,
  getExpiryNotice,
  isSafeDocumentUrl,
  redactSensitiveFields,
  reportToCsv,
  reportToExcelXml,
  reportToPrintableHtml,
  resolveReportDateRange,
  validateUploadFile,
} from './platformSuite';

test('DOCUMENT_CATEGORIES covers all 10 required categories', () => {
  assert.equal(DOCUMENT_CATEGORIES.length, 10);
  const keys = DOCUMENT_CATEGORIES.map((c) => c.key);
  for (const required of [
    'registration',
    'rwa',
    'meeting_minutes',
    'legal',
    'noc',
    'insurance',
    'vendor_contract',
    'financial',
    'policy',
    'resident_doc',
  ]) {
    assert.ok(keys.includes(required), `Missing category ${required}`);
  }
});

test('canAccessDocument enforces role-based visibility strictly', () => {
  assert.equal(canAccessDocument('admin_only', 'admin'), true);
  assert.equal(canAccessDocument('admin_only', 'resident'), false);
  assert.equal(canAccessDocument('committee', 'resident'), false);
  assert.equal(canAccessDocument('all', 'resident'), true);
  assert.equal(
    canAccessDocument('resident_only', 'resident', 'owner@example.com', 'owner@example.com'),
    true
  );
  assert.equal(
    canAccessDocument('resident_only', 'resident', 'owner@example.com', 'other@example.com'),
    false
  );
});

test('validateUploadFile and isSafeDocumentUrl block unsafe inputs', () => {
  assert.equal(validateUploadFile({ name: 'bye-laws.pdf', size: 2048 }).valid, true);
  assert.equal(validateUploadFile({ name: 'payload.exe', size: 100 }).valid, false);
  assert.equal(validateUploadFile({ name: 'script.html', size: 100 }).valid, false);
  assert.equal(validateUploadFile({ name: 'huge.pdf', size: 20 * 1024 * 1024 }).valid, false);

  assert.equal(isSafeDocumentUrl('https://example.com/doc.pdf'), true);
  assert.equal(isSafeDocumentUrl('/docs/a.pdf'), true);
  assert.equal(isSafeDocumentUrl('javascript:alert(1)'), false);
  assert.equal(isSafeDocumentUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeDocumentUrl('//evil.example/x.pdf'), false);
});

test('buildMeetingInviteText includes agenda and venue details', () => {
  const invite = buildMeetingInviteText({
    title: 'Annual General Meeting 2026',
    meetingType: 'agm',
    meetingDate: '2026-12-31',
    startTime: '11:00',
    venue: 'Clubhouse',
    agenda: '1. Audit report\n2. Elections',
  });
  assert.match(invite, /AGM/);
  assert.match(invite, /Clubhouse/);
  assert.match(invite, /Audit report/);
});

test('resolveReportDateRange computes presets accurately', () => {
  const ref = new Date('2026-06-15T10:00:00');
  assert.deepEqual(resolveReportDateRange('today', undefined, undefined, ref), {
    preset: 'today',
    label: 'Today',
    from: '2026-06-15',
    to: '2026-06-15',
  });
  assert.deepEqual(resolveReportDateRange('yesterday', undefined, undefined, ref), {
    preset: 'yesterday',
    label: 'Yesterday',
    from: '2026-06-14',
    to: '2026-06-14',
  });
  assert.deepEqual(resolveReportDateRange('last_month', undefined, undefined, ref), {
    preset: 'last_month',
    label: 'Last Month',
    from: '2026-05-01',
    to: '2026-05-31',
  });
  const swapped = resolveReportDateRange('custom', '2026-06-20', '2026-06-10', ref);
  assert.equal(swapped.from, '2026-06-10');
  assert.equal(swapped.to, '2026-06-20');
});

test('buildReportData and exports escape HTML and format CSV/Excel', () => {
  const range = { preset: 'this_month', label: 'This Month', from: '2026-12-01', to: '2026-12-31' };
  const report = buildReportData('complaints', range, {
    invoices: [],
    payments: [],
    expenses: [],
    tickets: [
      {
        id: 7,
        createdAt: '2026-12-12T08:00:00Z',
        unitId: 2,
        category: 'Plumbing',
        title: '<script>alert("xss")</script>',
        priority: 'high',
        status: 'open',
      },
    ],
    visitorLogs: [],
    staffAttendance: [],
    vendorPayments: [],
    amenityBookings: [],
    units: [{ id: 2, flatNumber: 'A-102' }],
  });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0][2], 'A-102');

  const csv = reportToCsv(report);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /Plumbing/);

  const xml = reportToExcelXml(report);
  assert.ok(!xml.includes('<script>'));
  assert.ok(xml.includes('&lt;script&gt;'));

  const html = reportToPrintableHtml(report);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes(escapeHtml('<script>alert("xss")</script>')));
});

test('calculateSubscriptionGst applies 15% annual discount and 18% GST', () => {
  const monthly = calculateSubscriptionGst(2000, 1);
  assert.equal(monthly.discount, 0);
  assert.equal(monthly.gstTotal, 360);
  assert.equal(monthly.grandTotal, 2360);

  const annual = calculateSubscriptionGst(2000, 12);
  assert.equal(annual.subtotal, 24000);
  assert.equal(annual.discount, 3600);
  assert.equal(annual.taxableValue, 20400);
  assert.equal(annual.cgst, 1836);
  assert.equal(annual.sgst, 1836);
  assert.equal(annual.grandTotal, 24072);
});

test('getExpiryNotice detects expired and upcoming renewals', () => {
  const now = new Date('2026-12-10T00:00:00Z');
  assert.equal(getExpiryNotice('2026-12-08T00:00:00Z', now).level, 'expired');
  assert.equal(getExpiryNotice('2026-12-20T00:00:00Z', now).level, 'soon');
  assert.equal(getExpiryNotice('2027-03-01T00:00:00Z', now).level, 'none');
});

test('redactSensitiveFields masks passwords, tokens, keys and Aadhaar/PAN', () => {
  const safe = redactSensitiveFields({
    user: 'admin',
    passwordHash: 'abc',
    apiKey: 'secret',
    nested: { accessToken: 'xyz', aadhaarNumber: '1234', note: 'ok' },
  });
  assert.equal(safe.passwordHash, '[REDACTED]');
  assert.equal(safe.apiKey, '[REDACTED]');
  assert.equal(safe.nested.accessToken, '[REDACTED]');
  assert.equal(safe.nested.aadhaarNumber, '[REDACTED]');
  assert.equal(safe.nested.note, 'ok');
  assert.equal(safe.user, 'admin');
});
