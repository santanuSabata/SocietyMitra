import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTenantAccess,
  canTransitionComplaint,
  filterByTenant,
  hasBookingConflict,
  hasPermission,
  makeTenantCode,
  matchesNotificationTarget,
  validateJournalEntry,
} from './enterpriseFeatures';

test('8-role RBAC permission matrix enforces strict module boundaries', () => {
  assert.equal(hasPermission('super_admin', 'societies', 'delete'), true);
  assert.equal(hasPermission('admin', 'billing', 'approve'), true);
  assert.equal(hasPermission('secretary', 'meetings', 'create'), true);
  assert.equal(hasPermission('secretary', 'accounting', 'edit'), false);
  assert.equal(hasPermission('treasurer', 'accounting', 'approve'), true);
  assert.equal(hasPermission('security_guard', 'visitors_security', 'create'), true);
  assert.equal(hasPermission('security_guard', 'billing', 'view'), false);
  assert.equal(hasPermission('facility_manager', 'facility_assets', 'edit'), true);
  assert.equal(hasPermission('resident', 'amenities', 'create'), true);
  assert.equal(hasPermission('resident', 'societies', 'view'), false);
  assert.equal(hasPermission('vendor', 'vendors_work', 'edit'), true);
  assert.equal(hasPermission('vendor', 'accounting', 'view'), false);
});

test('multi-tenant isolation filters cross-society data strictly', () => {
  const rows = [
    { id: 1, tenantId: 'SM-GRN-0001', title: 'Society 1' },
    { id: 2, tenantId: 'SM-OAK-0002', title: 'Society 2' },
    { id: 3, tenantId: 'SM-GRN-0001', title: 'Society 1b' },
  ];
  assert.equal(filterByTenant(rows, 'SM-GRN-0001', false).length, 2);
  assert.equal(filterByTenant(rows, 'SM-GRN-0001', true).length, 3);
  assert.equal(assertTenantAccess('SM-GRN-0001', 'SM-OAK-0002', false), false);
  assert.equal(assertTenantAccess('SM-GRN-0001', 'SM-GRN-0001', false), true);
  assert.equal(assertTenantAccess('SM-GRN-0001', 'SM-OAK-0002', true), true);
  assert.equal(makeTenantCode('Greenfield Heights', 1), 'SM-GREE-0001');
});

test('validateJournalEntry blocks unbalanced, negative, and single-line entries', () => {
  const ok = validateJournalEntry([
    { accountCode: '1100', accountName: 'HDFC Bank', accountType: 'asset', debit: 5000, credit: 0 },
    { accountCode: '4000', accountName: 'Maintenance Income', accountType: 'income', debit: 0, credit: 5000 },
  ]);
  assert.equal(ok.valid, true);
  assert.equal(ok.difference, 0);

  const unbalanced = validateJournalEntry([
    { accountCode: '1100', accountName: 'HDFC Bank', accountType: 'asset', debit: 5000, credit: 0 },
    { accountCode: '4000', accountName: 'Maintenance Income', accountType: 'income', debit: 0, credit: 4200 },
  ]);
  assert.equal(unbalanced.valid, false);
  assert.match(unbalanced.error || '', /Unbalanced/i);

  const single = validateJournalEntry([
    { accountCode: '1100', accountName: 'HDFC Bank', accountType: 'asset', debit: 500, credit: 0 },
  ]);
  assert.equal(single.valid, false);

  const negative = validateJournalEntry([
    { accountCode: '1100', accountName: 'HDFC Bank', accountType: 'asset', debit: -100, credit: 0 },
    { accountCode: '4000', accountName: 'Income', accountType: 'income', debit: 0, credit: -100 },
  ]);
  assert.equal(negative.valid, false);
});

test('hasBookingConflict prevents overlapping amenity time slots', () => {
  const existing = [
    { id: 1, amenityId: 2, bookingDate: '2026-12-31', startTime: '18:00', endTime: '20:00', status: 'confirmed' },
    { id: 2, amenityId: 2, bookingDate: '2026-12-31', startTime: '10:00', endTime: '12:00', status: 'cancelled' },
  ];
  assert.equal(
    hasBookingConflict(existing, { amenityId: 2, bookingDate: '2026-12-31', startTime: '19:00', endTime: '21:00' }),
    true
  );
  assert.equal(
    hasBookingConflict(existing, { amenityId: 2, bookingDate: '2026-12-31', startTime: '20:00', endTime: '21:00' }),
    false
  );
  // Cancelled slot should allow re-booking
  assert.equal(
    hasBookingConflict(existing, { amenityId: 2, bookingDate: '2026-12-31', startTime: '10:30', endTime: '11:30' }),
    false
  );
});

test('matchesNotificationTarget supports all, tower, floor, and specific resident targeting', () => {
  assert.equal(matchesNotificationTarget({ scope: 'all' }, { towerCode: 'C', floor: 5 }), true);
  assert.equal(
    matchesNotificationTarget({ scope: 'tower', towerCode: 'B' }, { towerCode: 'B', floor: 2 }),
    true
  );
  assert.equal(
    matchesNotificationTarget({ scope: 'tower', towerCode: 'B' }, { towerCode: 'A', floor: 2 }),
    false
  );
  assert.equal(
    matchesNotificationTarget({ scope: 'floor', towerCode: 'A', floor: 4 }, { towerCode: 'A', floor: 4 }),
    true
  );
  assert.equal(
    matchesNotificationTarget({ scope: 'resident', flatNumber: 'A-102' }, { flatNumber: 'A-102' }),
    true
  );
  assert.equal(
    matchesNotificationTarget({ scope: 'resident', email: 'priya@example.com' }, { email: 'PRIYA@example.com' }),
    true
  );
});

test('canTransitionComplaint allows valid workflow and reopening', () => {
  assert.equal(canTransitionComplaint('submitted', 'assigned'), true);
  assert.equal(canTransitionComplaint('resolved', 'closed'), true);
  assert.equal(canTransitionComplaint('closed', 'in_progress'), true);
  assert.equal(canTransitionComplaint('submitted', 'resolved'), false);
});
