export type GateDirection = 'auto' | 'entry' | 'exit';

export interface GatePosterConfig {
  code: string;
  name: string;
  location: string;
  direction: GateDirection;
  accentHex: string;
  helperLine: string;
  defaultFloorHint: string;
  guardPhone: string;
}

export const GATE_POSTERS: GatePosterConfig[] = [
  {
    code: 'MAIN-ENTRY',
    name: 'Main Entry Gate',
    location: 'North Boulevard · Barrier Lane 1',
    direction: 'entry',
    accentHex: '#059669',
    helperLine: 'Resident Entry Boom Barrier',
    defaultFloorHint: 'Proceed straight to B1 Resident or B2 EV Ramp',
    guardPhone: '+91 98200 10100',
  },
  {
    code: 'MAIN-EXIT',
    name: 'Main Exit Gate',
    location: 'North Boulevard · Barrier Lane 2',
    direction: 'exit',
    accentHex: '#0284c7',
    helperLine: 'Resident Exit Boom Barrier',
    defaultFloorHint: 'Your parking bay will be released automatically',
    guardPhone: '+91 98200 10100',
  },
  {
    code: 'BASEMENT-B1',
    name: 'Basement Ramp Gate',
    location: 'Tower A–F Underground Ramp',
    direction: 'auto',
    accentHex: '#7c3aed',
    helperLine: 'Auto Entry / Exit Boom Barrier',
    defaultFloorHint: 'Follow floor signage to B1 Covered or B2 EV Bays',
    guardPhone: '+91 98200 10102',
  },
  {
    code: 'PODIUM-P1',
    name: 'Podium Parking Gate',
    location: 'East Wing · Level P1 Ramp',
    direction: 'auto',
    accentHex: '#d97706',
    helperLine: 'Two-Wheeler & Overflow Gate',
    defaultFloorHint: 'Follow ramp signage to Podium Level 1',
    guardPhone: '+91 98200 10104',
  },
];

export function getGatePosterConfig(code: string | undefined | null): GatePosterConfig | null {
  const norm = String(code || '').trim().toUpperCase();
  return GATE_POSTERS.find((g) => g.code === norm) || null;
}

export function normalizePlate(plate: string | undefined | null): string {
  return String(plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Deterministic short integrity code embedded in each gate poster QR URL so
 * arbitrary URLs cannot spoof a SocietyMitra gate poster scan.
 */
export function computeGatePosterToken(gateCode: string, societySlug = 'greenfield-heights-chs'): string {
  const input = `SM-GATE:${societySlug.toUpperCase()}:${gateCode.toUpperCase()}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(0, 7);
}

export function isValidGatePosterToken(
  gateCode: string,
  token: string | undefined | null,
  societySlug = 'greenfield-heights-chs'
): boolean {
  if (!token) return false;
  return String(token).trim().toUpperCase() === computeGatePosterToken(gateCode, societySlug);
}

export function buildGatePosterUrl(
  origin: string,
  gate: Pick<GatePosterConfig, 'code' | 'direction'>,
  societySlug = 'greenfield-heights-chs'
): string {
  const base = origin.replace(/\/+$/, '');
  const token = computeGatePosterToken(gate.code, societySlug);
  const params = new URLSearchParams({
    gate: gate.code,
    dir: gate.direction,
    token,
  });
  return `${base}/gate-pass?${params.toString()}`;
}

export interface GateQrAllotment {
  id?: number;
  gateCode: string;
  residentEmail: string;
  residentName: string;
  flatNumber: string;
  vehiclePlate?: string | null;
  status: 'active' | 'revoked';
  token: string;
  allottedBy?: string;
  allottedAt?: string;
}

export function normalizeLoginEmail(email: string | undefined | null): string {
  return String(email || '').trim().toLowerCase();
}

export function computeResidentGateToken(
  gateCode: string,
  residentEmail: string,
  societySlug = 'greenfield-heights-chs'
): string {
  const emailNorm = normalizeLoginEmail(residentEmail);
  const input = `SM-RES-GATE:${societySlug.toUpperCase()}:${gateCode.toUpperCase()}:${emailNorm}`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `R${(h >>> 0).toString(36).toUpperCase().padStart(7, '0').slice(0, 7)}`;
}

export function buildResidentGateQrUrl(
  origin: string,
  gate: Pick<GatePosterConfig, 'code' | 'direction'>,
  residentEmail: string,
  societySlug = 'greenfield-heights-chs'
): string {
  const base = origin.replace(/\/+$/, '');
  const emailNorm = normalizeLoginEmail(residentEmail);
  const token = computeResidentGateToken(gate.code, emailNorm, societySlug);
  const params = new URLSearchParams({
    gate: gate.code,
    dir: gate.direction,
    for: emailNorm,
    token,
  });
  return `${base}/gate-pass?${params.toString()}`;
}

export interface ParsedGatePoster {
  gateCode: string;
  direction: GateDirection;
  token: string;
  allottedEmail: string | null;
  validToken: boolean;
  config: GatePosterConfig | null;
}

/**
 * Parses a scanned Gate Poster QR string (full URL, path+query, JSON payload, or code)
 * into a structured gate reference and validates its poster or resident-bound token.
 */
export function parseGatePosterInput(raw: string): ParsedGatePoster | null {
  const text = String(raw || '').trim();
  if (!text) return null;

  // Try JSON payload
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as Record<string, unknown>;
      const gateCode = String(obj.gate || obj.gateCode || '').toUpperCase().trim();
      if (!gateCode) return null;
      const dirRaw = String(obj.dir || obj.direction || 'auto').toLowerCase();
      const direction: GateDirection =
        dirRaw === 'entry' || dirRaw === 'exit' ? dirRaw : 'auto';
      const token = String(obj.token || '').trim().toUpperCase();
      const allottedRaw = String(obj.for || obj.residentEmail || obj.email || '').trim();
      const allottedEmail = allottedRaw ? normalizeLoginEmail(allottedRaw) : null;
      const config = getGatePosterConfig(gateCode);
      const validToken = allottedEmail
        ? token === computeResidentGateToken(gateCode, allottedEmail)
        : isValidGatePosterToken(gateCode, token);
      return {
        gateCode,
        direction,
        token,
        allottedEmail,
        validToken,
        config,
      };
    } catch {
      return null;
    }
  }

  // Try full URL or relative query string
  if (text.includes('gate=')) {
    try {
      const url = text.startsWith('http')
        ? new URL(text)
        : new URL(text.startsWith('/') ? text : `/${text}`, 'http://local');
      const gateCode = String(url.searchParams.get('gate') || '').toUpperCase().trim();
      if (!gateCode) return null;
      const config = getGatePosterConfig(gateCode);
      const dirRaw = String(url.searchParams.get('dir') || config?.direction || 'auto').toLowerCase();
      const direction: GateDirection =
        dirRaw === 'entry' || dirRaw === 'exit' ? dirRaw : 'auto';
      const token = String(url.searchParams.get('token') || '').trim().toUpperCase();
      const allottedRaw = String(url.searchParams.get('for') || '').trim();
      const allottedEmail = allottedRaw ? normalizeLoginEmail(allottedRaw) : null;
      const validToken = token
        ? allottedEmail
          ? token === computeResidentGateToken(gateCode, allottedEmail)
          : isValidGatePosterToken(gateCode, token)
        : false;
      return {
        gateCode,
        direction,
        token,
        allottedEmail,
        validToken,
        config,
      };
    } catch {
      return null;
    }
  }

  // Direct gate code shorthand (e.g., "SM-GATE-MAIN-ENTRY" or "MAIN-ENTRY")
  const cleaned = text.toUpperCase().replace(/^SM-GATE-/, '');
  const config = getGatePosterConfig(cleaned);
  if (!config) return null;
  return {
    gateCode: config.code,
    direction: config.direction,
    token: computeGatePosterToken(config.code),
    allottedEmail: null,
    validToken: true,
    config,
  };
}

export interface GateBulkAllotment {
  id?: number;
  gateCode: string;
  enabled: boolean;
  totalFlats: number;
  excludedEmails: string[];
  excludedFlats: string[];
  allottedBy?: string;
  allottedAt?: string;
}

export interface AllotmentCheckResult {
  valid: boolean;
  reason?: string;
  allotment?: GateQrAllotment;
  source?: 'individual' | 'all_flats';
}

/**
 * Strictly verifies that the scanned gate QR is allotted to the currently logged-in resident email.
 * Explicit per-member allotments (active or revoked) take precedence. If none matches, falls back
 * to an enabled bulk "All Flats" grant unless the member's email or flat has been removed.
 */
export function verifyGateQrAllotment(params: {
  gateCode: string;
  loggedInEmail: string | undefined | null;
  qrAllottedEmail?: string | null;
  qrToken?: string | null;
  allotments: GateQrAllotment[];
  bulkAllotment?: GateBulkAllotment | null;
  residentFlatNumber?: string | null;
}): AllotmentCheckResult {
  const email = normalizeLoginEmail(params.loggedInEmail);
  const gate = String(params.gateCode || '').toUpperCase().trim();

  if (!email) {
    return {
      valid: false,
      reason: 'Invalid QR — please sign in with your allotted resident login first.',
    };
  }

  if (params.qrAllottedEmail) {
    const targetEmail = normalizeLoginEmail(params.qrAllottedEmail);
    if (targetEmail !== email) {
      return {
        valid: false,
        reason: `Invalid QR code — this gate QR is allotted to ${targetEmail}, not your login (${email}).`,
      };
    }
    const expectedResToken = computeResidentGateToken(gate, targetEmail);
    if (params.qrToken && String(params.qrToken).trim().toUpperCase() !== expectedResToken) {
      return {
        valid: false,
        reason: 'Invalid QR code — QR signature does not match this resident login.',
      };
    }
  } else if (params.qrToken) {
    const validPoster = isValidGatePosterToken(gate, params.qrToken);
    const validPersonal =
      String(params.qrToken).trim().toUpperCase() === computeResidentGateToken(gate, email);
    if (!validPoster && !validPersonal) {
      return {
        valid: false,
        reason: 'Invalid QR code — unrecognized or tampered gate QR signature.',
      };
    }
  }

  const matched = params.allotments.find(
    (a) =>
      String(a.gateCode).toUpperCase() === gate &&
      normalizeLoginEmail(a.residentEmail) === email
  );

  if (matched) {
    if (matched.status !== 'active') {
      return {
        valid: false,
        reason: `Invalid QR code — your allotment for ${gate} (${email}) has been revoked.`,
      };
    }
    return { valid: true, allotment: matched, source: 'individual' };
  }

  const bulk = params.bulkAllotment;
  if (bulk && bulk.enabled && String(bulk.gateCode).toUpperCase() === gate) {
    const excludedEmails = (bulk.excludedEmails || []).map((e) => normalizeLoginEmail(e));
    const excludedFlats = (bulk.excludedFlats || []).map((f) => String(f || '').trim().toUpperCase());
    const userFlat = String(params.residentFlatNumber || '').trim().toUpperCase();

    if (excludedEmails.includes(email)) {
      return {
        valid: false,
        reason: `Invalid QR code — your login (${email}) has been removed from ${gate}.`,
      };
    }
    if (userFlat && excludedFlats.includes(userFlat)) {
      return {
        valid: false,
        reason: `Invalid QR code — flat ${userFlat} has been removed from ${gate}.`,
      };
    }

    return {
      valid: true,
      source: 'all_flats',
      allotment: {
        gateCode: gate,
        residentEmail: email,
        residentName: email.split('@')[0],
        flatNumber: userFlat || 'All Flats',
        status: 'active',
        token: computeResidentGateToken(gate, email),
        allottedBy: bulk.allottedBy || 'Admin',
        allottedAt: bulk.allottedAt,
      },
    };
  }

  return {
    valid: false,
    reason: `Invalid QR code — ${gate} QR is not allotted to your login (${email}).`,
  };
}

export function decideGatePosterAction(
  direction: GateDirection,
  hasActiveSession: boolean
): 'entry' | 'exit' {
  if (direction === 'entry') return 'entry';
  if (direction === 'exit') return 'exit';
  return hasActiveSession ? 'exit' : 'entry';
}
