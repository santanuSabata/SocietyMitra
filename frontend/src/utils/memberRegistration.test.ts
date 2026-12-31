import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMemberInviteUrl,
  canActivateMemberLogin,
  computeSocietyCoverage,
  evaluateInviteStatus,
  exportMembersToCsv,
  filterMembersBySociety,
  generateInviteToken,
  generateMemberCode,
  isSafeAttachmentUrl,
  isValidInviteTokenFormat,
  maskReferenceLast4,
  validateAttachmentFile,
  validateMemberRegistration,
} from './memberRegistration';

test('validateMemberRegistration enforces required society, flat, name, phone, and role', () => {
  const ok = validateMemberRegistration({
    tenantId: 2,
    flatNumber: 'B-204',
    fullName: 'Anita Sharma',
    relation: 'owner',
    phone: '+91 98765 43210',
    email: 'anita@example.com',
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, {});

  const bad = validateMemberRegistration({
    tenantId: 0,
    flatNumber: '',
    fullName: 'A',
    relation: 'guest',
    phone: '12345',
    email: 'not-an-email',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.tenantId);
  assert.ok(bad.errors.flatNumber);
  assert.ok(bad.errors.fullName);
  assert.ok(bad.errors.phone);
  assert.ok(bad.errors.email);
  assert.ok(bad.errors.relation);
});

test('generateMemberCode formats deterministic tenant-scoped member IDs', () => {
  assert.equal(generateMemberCode(3, 42), 'MEM-S3-0042');
  assert.equal(generateMemberCode(12, 'ab9876'), 'MEM-S12-9876');
});

test('filterMembersBySociety isolates societies, status, and search query', () => {
  const rows = [
    {
      id: 1,
      tenantId: 1,
      societyName: 'Greenfield CHS',
      flatNumber: 'A-101',
      fullName: 'Rajesh Verma',
      relation: 'owner',
      phone: '9876543210',
      membershipStatus: 'approved',
    },
    {
      id: 2,
      tenantId: 2,
      societyName: 'Emerald Residency',
      flatNumber: 'B-302',
      fullName: 'Meera Nair',
      relation: 'tenant',
      phone: '9988776655',
      membershipStatus: 'pending',
    },
  ];
  assert.equal(filterMembersBySociety(rows, { tenantId: 1 }).length, 1);
  assert.equal(filterMembersBySociety(rows, { tenantId: 2, status: 'pending' }).length, 1);
  assert.equal(filterMembersBySociety(rows, { tenantId: 1, status: 'pending' }).length, 0);
  assert.equal(filterMembersBySociety(rows, { search: 'meera' }).length, 1);
});

test('computeSocietyCoverage flags every society with zero approved members as required', () => {
  const societies = [
    { id: 1, name: 'Greenfield CHS', city: 'Pune' },
    { id: 2, name: 'Oakwood Enclave', city: 'Mumbai' },
  ];
  const members = [
    { id: 1, tenantId: 1, flatNumber: 'A-101', fullName: 'Owner 1', relation: 'owner', phone: '9876543210', membershipStatus: 'approved' },
    { id: 2, tenantId: 2, flatNumber: 'C-201', fullName: 'Pending 1', relation: 'tenant', phone: '9876500000', membershipStatus: 'pending' },
  ];
  const cov = computeSocietyCoverage(societies, members);
  assert.equal(cov[0].registrationRequired, false);
  assert.equal(cov[0].approvedCount, 1);
  assert.equal(cov[1].registrationRequired, true);
  assert.equal(cov[1].pendingCount, 1);
});

test('exportMembersToCsv outputs BOM-prefixed RFC-4180 CSV', () => {
  const csv = exportMembersToCsv([
    {
      id: 1,
      tenantId: 1,
      societyName: 'Greenfield, Phase 1',
      memberCode: 'MEM-S1-0001',
      flatNumber: 'A-101',
      fullName: 'Rajesh Verma',
      relation: 'owner',
      phone: '9876543210',
      membershipStatus: 'approved',
      verificationStatus: 'verified',
      loginStatus: 'active',
    },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /"Greenfield, Phase 1"/);
  assert.match(csv, /MEM-S1-0001/);
  assert.match(csv, /verified/);
  assert.match(csv, /active/);
});

test('generateInviteToken and buildMemberInviteUrl produce valid opaque invite links', () => {
  const token = generateInviteToken();
  assert.ok(isValidInviteTokenFormat(token));
  assert.equal(isValidInviteTokenFormat('BAD-TOKEN'), false);
  const url = buildMemberInviteUrl('https://society.example.com/', token);
  assert.equal(url, `https://society.example.com/member-join?token=${encodeURIComponent(token)}`);
});

test('evaluateInviteStatus blocks revoked, expired, and exhausted invite links', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  assert.equal(
    evaluateInviteStatus({ status: 'active', expiresAt: '2027-01-05T12:00:00Z', maxUses: 1, usedCount: 0 }, now).valid,
    true
  );
  assert.equal(
    evaluateInviteStatus({ status: 'revoked', expiresAt: '2027-01-05T12:00:00Z', maxUses: 1, usedCount: 0 }, now).status,
    'revoked'
  );
  assert.equal(
    evaluateInviteStatus({ status: 'active', expiresAt: '2026-12-20T12:00:00Z', maxUses: 1, usedCount: 0 }, now).status,
    'expired'
  );
  assert.equal(
    evaluateInviteStatus({ status: 'active', expiresAt: '2027-01-05T12:00:00Z', maxUses: 2, usedCount: 2 }, now).status,
    'used'
  );
});

test('canActivateMemberLogin gates login activation on verification, flat, and valid email', () => {
  assert.equal(
    canActivateMemberLogin({ verificationStatus: 'pending', flatNumber: 'A-102', email: 'a@b.com' }).allowed,
    false
  );
  assert.equal(
    canActivateMemberLogin({ verificationStatus: 'verified', flatNumber: '', email: 'a@b.com' }).allowed,
    false
  );
  assert.equal(
    canActivateMemberLogin({ verificationStatus: 'verified', flatNumber: 'A-102', email: 'invalid' }).allowed,
    false
  );
  assert.equal(
    canActivateMemberLogin({ verificationStatus: 'verified', flatNumber: 'A-102', email: 'owner@example.com' }).allowed,
    true
  );
});

test('attachment validation and masking block unsafe URLs, executables, and oversized files', () => {
  assert.equal(validateAttachmentFile({ name: 'sale_deed.pdf', size: 1024 }).valid, true);
  assert.equal(validateAttachmentFile({ name: 'malware.exe', size: 1024 }).valid, false);
  assert.equal(validateAttachmentFile({ name: 'huge.png', size: 9 * 1024 * 1024 }).valid, false);
  assert.equal(isSafeAttachmentUrl('https://drive.google.com/file/abc'), true);
  assert.equal(isSafeAttachmentUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAttachmentUrl('data:text/html,hi'), false);
  assert.equal(maskReferenceLast4('1234-5678-9012'), '9012');
});
