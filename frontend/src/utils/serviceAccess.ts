import { escapeCsvField } from './kycCsv';

export type ServiceCategory = 'delivery_agent' | 'maid' | 'driver' | 'vendor';
export type AccessPassStatus = 'active' | 'pending' | 'revoked' | 'blocked';

export const SERVICE_CATEGORIES: { key: ServiceCategory; label: string; prefix: string }[] = [
  { key: 'delivery_agent', label: 'Delivery Agent', prefix: 'DLV' },
  { key: 'maid', label: 'Maid / Domestic Help', prefix: 'MAD' },
  { key: 'driver', label: 'Driver', prefix: 'DRV' },
  { key: 'vendor', label: 'Vendor / Technician', prefix: 'VND' },
];

export const SERVICE_CATEGORY_LABEL: Record<ServiceCategory, string> = Object.fromEntries(
  SERVICE_CATEGORIES.map((c) => [c.key, c.label])
) as Record<ServiceCategory, string>;

export interface ServiceAccessPass {
  id: number;
  passCode: string;
  category: ServiceCategory;
  fullName: string;
  phone: string;
  company: string;
  allowedFlats: string[]; // ['ALL'] or ['A-101', 'A-102']
  vehicleNumber?: string;
  validFrom: string; // HH:MM
  validUntil: string; // HH:MM
  expiresAt: string; // YYYY-MM-DD
  idVerified: boolean;
  status: AccessPassStatus;
  isInside: boolean;
  lastEntryAt?: string | null;
  lastExitAt?: string | null;
  createdAt?: string;
}

export interface AccessPassInput {
  category: ServiceCategory | string;
  fullName: string;
  phone: string;
  company?: string;
  allowedFlatsRaw: string;
  vehicleNumber?: string;
  validFrom: string;
  validUntil: string;
  expiresAt: string;
  idVerified?: boolean;
}

const PASS_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateSecurePassCode(category: ServiceCategory): string {
  const prefix = SERVICE_CATEGORIES.find((c) => c.key === category)?.prefix || 'SVC';
  const buf = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < 6; i++) code += PASS_CHARS[buf[i] % PASS_CHARS.length];
  return `${prefix}-${code}`;
}

export function parseAllowedFlats(raw: string): string[] {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (!cleaned || cleaned === 'ALL' || cleaned === '*') return ['ALL'];
  const items = cleaned
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 ? Array.from(new Set(items)) : ['ALL'];
}

export function validateAccessPassInput(input: AccessPassInput): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const validCats = new Set<string>(SERVICE_CATEGORIES.map((c) => c.key));
  if (!validCats.has(String(input.category || ''))) {
    errors.category = 'Select a valid service role.';
  }
  if (!input.fullName || input.fullName.trim().length < 2) {
    errors.fullName = 'Full name is required (min 2 characters).';
  }
  const digits = String(input.phone || '').replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) {
    errors.phone = 'Enter a valid 10-digit mobile number.';
  }
  if (!/^\d{2}:\d{2}$/.test(input.validFrom) || !/^\d{2}:\d{2}$/.test(input.validUntil)) {
    errors.timeWindow = 'Provide valid entry hours (HH:MM).';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
    errors.expiresAt = 'Select a valid pass expiry date.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function verifyPassEntry(
  pass: ServiceAccessPass | null | undefined,
  opts?: { flatNumber?: string; todayDate?: string; currentTimeHHMM?: string }
): { allowed: boolean; decision: 'ALLOW' | 'DENY'; reason: string } {
  if (!pass) {
    return { allowed: false, decision: 'DENY', reason: 'Invalid pass code — no matching record found.' };
  }
  if (pass.status === 'blocked') {
    return { allowed: false, decision: 'DENY', reason: 'Access DENIED — this individual is blocked by security.' };
  }
  if (pass.status === 'revoked') {
    return { allowed: false, decision: 'DENY', reason: 'Access DENIED — this pass has been revoked.' };
  }
  if (pass.status === 'pending') {
    return { allowed: false, decision: 'DENY', reason: 'Access DENIED — pass is still awaiting approval.' };
  }

  const now = new Date();
  const today =
    opts?.todayDate ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (pass.expiresAt && pass.expiresAt < today) {
    return { allowed: false, decision: 'DENY', reason: `Access DENIED — pass expired on ${pass.expiresAt}.` };
  }

  const curTime =
    opts?.currentTimeHHMM ||
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (pass.validFrom && pass.validUntil && pass.validFrom <= pass.validUntil) {
    if (curTime < pass.validFrom || curTime > pass.validUntil) {
      return {
        allowed: false,
        decision: 'DENY',
        reason: `Access DENIED — outside permitted entry hours (${pass.validFrom}–${pass.validUntil}).`,
      };
    }
  }

  const requestedFlat = String(opts?.flatNumber || '').trim().toUpperCase();
  if (requestedFlat && !pass.allowedFlats.includes('ALL') && !pass.allowedFlats.includes(requestedFlat)) {
    return {
      allowed: false,
      decision: 'DENY',
      reason: `Access DENIED — pass is not authorized for flat ${requestedFlat}.`,
    };
  }

  return {
    allowed: true,
    decision: 'ALLOW',
    reason: `Verified ${SERVICE_CATEGORY_LABEL[pass.category] || pass.category} — authorized for ${
      pass.allowedFlats.includes('ALL') ? 'all flats' : pass.allowedFlats.join(', ')
    }.`,
  };
}

export const ACCESS_PASS_CSV_HEADERS = [
  'Pass Code',
  'Category',
  'Full Name',
  'Phone',
  'Company',
  'Allowed Flats',
  'Vehicle',
  'Valid From',
  'Valid Until',
  'Expires At',
  'ID Verified',
  'Status',
  'Inside',
];

export function exportAccessPassesCsv(passes: ServiceAccessPass[]): string {
  const lines = [
    ACCESS_PASS_CSV_HEADERS.map(escapeCsvField).join(','),
    ...passes.map((p) =>
      [
        p.passCode,
        SERVICE_CATEGORY_LABEL[p.category] || p.category,
        p.fullName,
        p.phone,
        p.company,
        p.allowedFlats.join('; '),
        p.vehicleNumber || '',
        p.validFrom,
        p.validUntil,
        p.expiresAt,
        p.idVerified ? 'Yes' : 'No',
        p.status,
        p.isInside ? 'Yes' : 'No',
      ]
        .map(escapeCsvField)
        .join(',')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}
