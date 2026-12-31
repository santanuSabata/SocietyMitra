import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildKycSampleCsv,
  exportKycRecordsToCsv,
  parseCsvLine,
  parseKycImportCsv,
  parseKycImportJson,
} from './kycCsv';

test('parseCsvLine handles quoted commas and escaped quotes', () => {
  const cols = parseCsvLine('A-101,"Sharma, Rajesh",owner,"+91 98201 11223","Note ""VIP""",verified');
  assert.deepEqual(cols, [
    'A-101',
    'Sharma, Rajesh',
    'owner',
    '+91 98201 11223',
    'Note "VIP"',
    'verified',
  ]);
});

test('exportKycRecordsToCsv round-trips cleanly through parseKycImportCsv', () => {
  const sampleCsv = buildKycSampleCsv();
  const parsed = parseKycImportCsv(sampleCsv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 4);
  assert.equal(parsed.rows[0].flatNumber, 'A-101');
  assert.equal(parsed.rows[0].relation, 'owner');
  assert.equal(parsed.rows[0].kycStatus, 'verified');
  assert.equal(parsed.rows[2].relation, 'pet');

  const reExported = exportKycRecordsToCsv(parsed.rows);
  const roundTrip = parseKycImportCsv(reExported);
  assert.equal(roundTrip.errors.length, 0);
  assert.deepEqual(roundTrip.rows, parsed.rows);
});

test('parseKycImportCsv reports missing required fields without aborting valid rows', () => {
  const csv = [
    'Flat,Name,Type,Phone,Status',
    'b-202,Anita Rao,co-owner,+91 98111 22334,verified',
    ',Missing Flat,tenant,+91 99999 00000,pending',
    'C-301,Milo,pet,,',
  ].join('\n');

  const res = parseKycImportCsv(csv);
  assert.equal(res.rows.length, 2);
  assert.equal(res.errors.length, 1);
  assert.equal(res.rows[0].flatNumber, 'B-202');
  assert.equal(res.rows[0].relation, 'owner');
  assert.equal(res.rows[1].relation, 'pet');
  assert.equal(res.rows[1].kycStatus, 'pending');
});

test('parseKycImportJson supports array and wrapped records payloads', () => {
  const wrapped = JSON.stringify({
    records: [
      { flatNumber: 'D-104', residentName: 'Vikram Joshi', relation: 'owner', kycStatus: 'verified' },
    ],
  });
  const res = parseKycImportJson(wrapped);
  assert.equal(res.errors.length, 0);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].flatNumber, 'D-104');

  const bad = parseKycImportJson('{not-json');
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors.length, 1);
});
