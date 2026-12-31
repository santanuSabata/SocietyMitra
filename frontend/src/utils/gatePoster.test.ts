import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGatePosterUrl,
  computeGatePosterToken,
  decideGatePosterAction,
  GATE_POSTERS,
  isValidGatePosterToken,
  normalizePlate,
  parseGatePosterInput,
} from './gatePoster';

test('buildGatePosterUrl produces a parseable URL with a valid poster token', () => {
  const gate = GATE_POSTERS[0];
  const url = buildGatePosterUrl('https://societymitra.app', gate);
  assert.ok(url.startsWith('https://societymitra.app/gate-pass?'));
  const parsed = parseGatePosterInput(url);
  assert.ok(parsed);
  assert.equal(parsed.gateCode, 'MAIN-ENTRY');
  assert.equal(parsed.direction, 'entry');
  assert.equal(parsed.validToken, true);
  assert.equal(parsed.config?.name, 'Main Entry Gate');
});

test('isValidGatePosterToken rejects tampered tokens', () => {
  const token = computeGatePosterToken('MAIN-ENTRY');
  assert.equal(isValidGatePosterToken('MAIN-ENTRY', token), true);
  assert.equal(isValidGatePosterToken('MAIN-ENTRY', 'BADTOKN'), false);
  assert.equal(isValidGatePosterToken('MAIN-EXIT', token), false);
});

test('parseGatePosterInput supports JSON payloads and direct gate codes', () => {
  const token = computeGatePosterToken('BASEMENT-B1');
  const fromJson = parseGatePosterInput(
    JSON.stringify({ gate: 'BASEMENT-B1', dir: 'auto', token })
  );
  assert.equal(fromJson?.gateCode, 'BASEMENT-B1');
  assert.equal(fromJson?.validToken, true);

  const fromCode = parseGatePosterInput('SM-GATE-MAIN-EXIT');
  assert.equal(fromCode?.gateCode, 'MAIN-EXIT');
  assert.equal(fromCode?.direction, 'exit');
  assert.equal(fromCode?.validToken, true);

  assert.equal(parseGatePosterInput('not-a-valid-gate'), null);
});

test('decideGatePosterAction chooses entry/exit based on gate direction and active session', () => {
  assert.equal(decideGatePosterAction('entry', true), 'entry');
  assert.equal(decideGatePosterAction('exit', false), 'exit');
  assert.equal(decideGatePosterAction('auto', false), 'entry');
  assert.equal(decideGatePosterAction('auto', true), 'exit');
  assert.equal(normalizePlate('mh 12 ab-1024'), 'MH12AB1024');
});

test('resident-bound QR URLs encode allotted login and verify strictly', async () => {
  const { buildResidentGateQrUrl, computeResidentGateToken, verifyGateQrAllotment } = await import('./gatePoster');
  const gate = GATE_POSTERS[0];
  const ownerEmail = 'owner.a102@example.com';
  const url = buildResidentGateQrUrl('https://societymitra.app', gate, ownerEmail);
  const parsed = parseGatePosterInput(url);

  assert.ok(parsed);
  assert.equal(parsed.allottedEmail, ownerEmail);
  assert.equal(parsed.validToken, true);

  const allotments = [
    {
      id: 1,
      gateCode: 'MAIN-ENTRY',
      residentEmail: ownerEmail,
      residentName: 'Priya Nair',
      flatNumber: 'A-102',
      status: 'active' as const,
      token: computeResidentGateToken('MAIN-ENTRY', ownerEmail),
    },
    {
      id: 2,
      gateCode: 'MAIN-EXIT',
      residentEmail: ownerEmail,
      residentName: 'Priya Nair',
      flatNumber: 'A-102',
      status: 'revoked' as const,
      token: computeResidentGateToken('MAIN-EXIT', ownerEmail),
    },
  ];

  // Allowed: allotted resident scanning their own QR
  assert.equal(
    verifyGateQrAllotment({
      gateCode: 'MAIN-ENTRY',
      loggedInEmail: ownerEmail,
      qrAllottedEmail: parsed.allottedEmail,
      qrToken: parsed.token,
      allotments,
    }).valid,
    true
  );

  // Invalid: another resident login scanning owner's QR
  const wrongUser = verifyGateQrAllotment({
    gateCode: 'MAIN-ENTRY',
    loggedInEmail: 'stranger@example.com',
    qrAllottedEmail: parsed.allottedEmail,
    qrToken: parsed.token,
    allotments,
  });
  assert.equal(wrongUser.valid, false);
  assert.match(wrongUser.reason || '', /Invalid QR/i);

  // Invalid: unallotted gate poster QR
  const unallotted = verifyGateQrAllotment({
    gateCode: 'PODIUM-P1',
    loggedInEmail: ownerEmail,
    qrToken: computeGatePosterToken('PODIUM-P1'),
    allotments,
  });
  assert.equal(unallotted.valid, false);
  assert.match(unallotted.reason || '', /not allotted/i);

  // Invalid: revoked allotment
  const revoked = verifyGateQrAllotment({
    gateCode: 'MAIN-EXIT',
    loggedInEmail: ownerEmail,
    qrToken: computeGatePosterToken('MAIN-EXIT'),
    allotments,
  });
  assert.equal(revoked.valid, false);
  assert.match(revoked.reason || '', /revoked/i);
});

test('bulk all-flats allotment grants access to all flats except removed members and revoked overrides', async () => {
  const { verifyGateQrAllotment, computeResidentGateToken } = await import('./gatePoster');
  const bulk = {
    gateCode: 'MAIN-ENTRY',
    enabled: true,
    totalFlats: 600,
    excludedEmails: ['removed.member@example.com'],
    excludedFlats: ['C-404'],
  };

  // Resident not explicitly listed is allowed via All-Flats grant
  const allowed = verifyGateQrAllotment({
    gateCode: 'MAIN-ENTRY',
    loggedInEmail: 'flat.b205@example.com',
    qrToken: computeGatePosterToken('MAIN-ENTRY'),
    allotments: [],
    bulkAllotment: bulk,
    residentFlatNumber: 'B-205',
  });
  assert.equal(allowed.valid, true);
  assert.equal(allowed.source, 'all_flats');

  // Removed email is blocked with Invalid QR
  const removedEmail = verifyGateQrAllotment({
    gateCode: 'MAIN-ENTRY',
    loggedInEmail: 'removed.member@example.com',
    qrToken: computeGatePosterToken('MAIN-ENTRY'),
    allotments: [],
    bulkAllotment: bulk,
  });
  assert.equal(removedEmail.valid, false);
  assert.match(removedEmail.reason || '', /removed/i);

  // Removed flat is blocked with Invalid QR
  const removedFlat = verifyGateQrAllotment({
    gateCode: 'MAIN-ENTRY',
    loggedInEmail: 'owner.c404@example.com',
    qrToken: computeGatePosterToken('MAIN-ENTRY'),
    allotments: [],
    bulkAllotment: bulk,
    residentFlatNumber: 'C-404',
  });
  assert.equal(removedFlat.valid, false);
  assert.match(removedFlat.reason || '', /C-404/);

  // Explicit per-member revocation overrides bulk all-flats grant
  const revokedOverride = verifyGateQrAllotment({
    gateCode: 'MAIN-ENTRY',
    loggedInEmail: 'revoked.owner@example.com',
    qrToken: computeGatePosterToken('MAIN-ENTRY'),
    allotments: [
      {
        id: 9,
        gateCode: 'MAIN-ENTRY',
        residentEmail: 'revoked.owner@example.com',
        residentName: 'Revoked Owner',
        flatNumber: 'A-109',
        status: 'revoked',
        token: computeResidentGateToken('MAIN-ENTRY', 'revoked.owner@example.com'),
      },
    ],
    bulkAllotment: bulk,
  });
  assert.equal(revokedOverride.valid, false);
  assert.match(revokedOverride.reason || '', /revoked/i);
});

