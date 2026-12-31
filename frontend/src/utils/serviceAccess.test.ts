import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportAccessPassesCsv,
  generateSecurePassCode,
  parseAllowedFlats,
  validateAccessPassInput,
  verifyPassEntry,
  type ServiceAccessPass,
} from './serviceAccess';

const basePass: ServiceAccessPass = {
  id: 1,
  passCode: 'MAD-AB23CD',
  category: 'maid',
  fullName: 'Sunita Devi',
  phone: '9876543210',
  company: 'Domestic Help',
  allowedFlats: ['A-101', 'A-102'],
  validFrom: '07:00',
  validUntil: '19:00',
  expiresAt: '2027-01-31',
  idVerified: true,
  status: 'active',
  isInside: false,
};

test('generateSecurePassCode uses role prefix and 6-char safe token', () => {
  assert.match(generateSecurePassCode('delivery_agent'), /^DLV-[A-Z0-9]{6}$/);
  assert.match(generateSecurePassCode('maid'), /^MAD-[A-Z0-9]{6}$/);
  assert.match(generateSecurePassCode('driver'), /^DRV-[A-Z0-9]{6}$/);
  assert.match(generateSecurePassCode('vendor'), /^VND-[A-Z0-9]{6}$/);
});

test('parseAllowedFlats normalizes lists and defaults blank to ALL', () => {
  assert.deepEqual(parseAllowedFlats(''), ['ALL']);
  assert.deepEqual(parseAllowedFlats('a-101, A-102; a-101'), ['A-101', 'A-102']);
});

test('validateAccessPassInput flags invalid phones, categories, and dates', () => {
  assert.equal(
    validateAccessPassInput({
      category: 'driver',
      fullName: 'Ramesh Kumar',
      phone: '+91 98765 43210',
      allowedFlatsRaw: 'B-201',
      validFrom: '06:00',
      validUntil: '22:00',
      expiresAt: '2027-02-01',
    }).valid,
    true
  );
  const bad = validateAccessPassInput({
    category: 'unknown',
    fullName: 'X',
    phone: '123',
    allowedFlatsRaw: '',
    validFrom: '6am',
    validUntil: '22:00',
    expiresAt: 'bad-date',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.category);
  assert.ok(bad.errors.fullName);
  assert.ok(bad.errors.phone);
  assert.ok(bad.errors.timeWindow);
  assert.ok(bad.errors.expiresAt);
});

test('verifyPassEntry enforces blocked, revoked, expired, hours, and flat checks', () => {
  assert.equal(
    verifyPassEntry(basePass, { flatNumber: 'A-101', todayDate: '2026-12-30', currentTimeHHMM: '10:00' }).allowed,
    true
  );
  assert.equal(
    verifyPassEntry(basePass, { flatNumber: 'C-909', todayDate: '2026-12-30', currentTimeHHMM: '10:00' }).allowed,
    false
  );
  assert.equal(
    verifyPassEntry(basePass, { todayDate: '2026-12-30', currentTimeHHMM: '21:30' }).allowed,
    false
  );
  assert.equal(
    verifyPassEntry(basePass, { todayDate: '2027-02-15', currentTimeHHMM: '10:00' }).allowed,
    false
  );
  assert.equal(verifyPassEntry({ ...basePass, status: 'blocked' }).decision, 'DENY');
  assert.equal(verifyPassEntry({ ...basePass, status: 'revoked' }).decision, 'DENY');
  assert.equal(verifyPassEntry(null).decision, 'DENY');
});

test('exportAccessPassesCsv outputs BOM-prefixed CSV', () => {
  const csv = exportAccessPassesCsv([basePass]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /MAD-AB23CD/);
  assert.match(csv, /Sunita Devi/);
});
