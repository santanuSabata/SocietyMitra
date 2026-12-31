import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFacilitySampleCsv,
  exportFacilityAssetsToCsv,
  parseFacilityImportCsv,
  parseFacilityImportJson,
} from './facilityCsv';

test('facility CSV export round-trips cleanly through import parser', () => {
  const sample = buildFacilitySampleCsv();
  const parsed = parseFacilityImportCsv(sample);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 4);
  assert.equal(parsed.rows[0].assetType, 'lift');
  assert.equal(parsed.rows[1].status, 'maintenance_due');

  const reExported = exportFacilityAssetsToCsv(parsed.rows);
  const roundTrip = parseFacilityImportCsv(reExported);
  assert.equal(roundTrip.errors.length, 0);
  assert.deepEqual(roundTrip.rows, parsed.rows);
});

test('parseFacilityImportCsv normalizes types, statuses, and flags missing names', () => {
  const csv = [
    'Name,Category,Area,Vendor,Status',
    'STP Motor 2,Sewage Plant,Basement,AquaTech,Under Repair',
    ',Lift,Tower B,KONE,Operational',
    'Lobby Cleaning,Housekeeping,Tower C,CleanPro,Due',
  ].join('\n');

  const res = parseFacilityImportCsv(csv);
  assert.equal(res.rows.length, 2);
  assert.equal(res.errors.length, 1);
  assert.equal(res.rows[0].assetType, 'stp');
  assert.equal(res.rows[0].status, 'under_repair');
  assert.equal(res.rows[1].assetType, 'housekeeping');
  assert.equal(res.rows[1].status, 'maintenance_due');
});

test('parseFacilityImportJson supports assets wrapper and rejects invalid JSON', () => {
  const res = parseFacilityImportJson(
    JSON.stringify({ assets: [{ assetName: 'Solar Array A', assetType: 'solar', location: 'Roof' }] })
  );
  assert.equal(res.errors.length, 0);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].assetType, 'solar');

  const bad = parseFacilityImportJson('nope');
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors.length, 1);
});
