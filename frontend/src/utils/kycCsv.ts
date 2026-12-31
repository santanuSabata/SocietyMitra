export type KycRelation = 'owner' | 'tenant' | 'family_member' | 'pet';
export type KycStatus = 'pending' | 'verified';

export interface KycImportRow {
  flatNumber: string;
  residentName: string;
  mobile: string;
  relation: KycRelation;
  emergencyContact: string;
  petDetails: string;
  kycDocRef: string;
  kycStatus: KycStatus;
}

export const KYC_CSV_HEADERS = [
  'flatNumber',
  'residentName',
  'relation',
  'mobile',
  'emergencyContact',
  'petDetails',
  'kycDocRef',
  'kycStatus',
] as const;

export function escapeCsvField(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportKycRecordsToCsv(records: KycImportRow[]): string {
  const lines = [KYC_CSV_HEADERS.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.flatNumber,
        r.residentName,
        r.relation,
        r.mobile,
        r.emergencyContact,
        r.petDetails,
        r.kycDocRef,
        r.kycStatus,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildKycSampleCsv(): string {
  const sample: KycImportRow[] = [
    {
      flatNumber: 'A-101',
      residentName: 'Rajesh Sharma',
      relation: 'owner',
      mobile: '+91 98201 11223',
      emergencyContact: 'Sunita Sharma +91 98201 99887',
      petDetails: '',
      kycDocRef: 'AADHAAR-4521',
      kycStatus: 'verified',
    },
    {
      flatNumber: 'A-102',
      residentName: 'Aarav Nair',
      relation: 'family_member',
      mobile: '+91 98201 22335',
      emergencyContact: 'Priya Nair +91 98201 22334',
      petDetails: '',
      kycDocRef: 'PASSPORT-7812',
      kycStatus: 'pending',
    },
    {
      flatNumber: 'A-102',
      residentName: 'Bruno',
      relation: 'pet',
      mobile: '',
      emergencyContact: 'Priya Nair +91 98201 22334',
      petDetails: 'Golden Retriever · Vaccinated 2026',
      kycDocRef: '',
      kycStatus: 'verified',
    },
    {
      flatNumber: 'B-204',
      residentName: 'Karan Mehta',
      relation: 'tenant',
      mobile: '+91 98330 44556',
      emergencyContact: 'Neha Mehta +91 98330 44557',
      petDetails: '',
      kycDocRef: 'PAN-9012',
      kycStatus: 'pending',
    },
  ];
  return exportKycRecordsToCsv(sample);
}

/**
 * RFC-4180 aware single-line CSV splitter handling quoted commas and escaped double quotes.
 */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeHeader(h: string): string {
  return h.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeRelation(raw: unknown): KycRelation {
  const s = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
  if (s === 'owner' || s === 'coowner') return 'owner';
  if (s === 'tenant') return 'tenant';
  if (s === 'pet') return 'pet';
  return 'family_member';
}

function normalizeStatus(raw: unknown): KycStatus {
  return String(raw || '').trim().toLowerCase() === 'verified' ? 'verified' : 'pending';
}

function mapRawObjectToRow(obj: Record<string, unknown>, rowIndex: number): {
  row?: KycImportRow;
  error?: string;
} {
  const byKey = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    byKey.set(normalizeHeader(k), v);
  }
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const val = byKey.get(normalizeHeader(k));
      if (val !== undefined && val !== null && String(val).trim() !== '') {
        return String(val).trim();
      }
    }
    return '';
  };

  const flatNumber = pick('flatNumber', 'flat', 'unit', 'unitNumber').toUpperCase();
  const residentName = pick('residentName', 'name', 'fullName', 'memberName', 'petName');

  if (!flatNumber || !residentName) {
    return {
      error: `Row ${rowIndex}: missing required flatNumber or residentName.`,
    };
  }

  return {
    row: {
      flatNumber,
      residentName,
      relation: normalizeRelation(pick('relation', 'type', 'role', 'category')),
      mobile: pick('mobile', 'phone', 'mobileNumber'),
      emergencyContact: pick('emergencyContact', 'emergency', 'sosContact'),
      petDetails: pick('petDetails', 'pet', 'breed', 'notes'),
      kycDocRef: pick('kycDocRef', 'kyc', 'docRef', 'documentRef'),
      kycStatus: normalizeStatus(pick('kycStatus', 'status', 'verified')),
    },
  };
}

export function parseKycImportCsv(rawText: string): {
  rows: KycImportRow[];
  errors: string[];
} {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { rows: [], errors: ['CSV file is empty.'] };

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { rows: [], errors: ['CSV must include a header row and at least one data row.'] };
  }

  const headers = parseCsvLine(lines[0]);
  const rows: KycImportRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    const parsed = mapRawObjectToRow(obj, i + 1);
    if (parsed.row) rows.push(parsed.row);
    else if (parsed.error) errors.push(parsed.error);
  }

  return { rows, errors };
}

export function parseKycImportJson(rawText: string): {
  rows: KycImportRow[];
  errors: string[];
} {
  try {
    const parsed = JSON.parse(String(rawText || '').trim()) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown[] }).records)
      ? (parsed as { records: unknown[] }).records
      : null;

    if (!list) {
      return { rows: [], errors: ['JSON must be an array of records or { "records": [...] }.'] };
    }

    const rows: KycImportRow[] = [];
    const errors: string[] = [];
    list.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push(`Row ${idx + 1}: invalid record object.`);
        return;
      }
      const res = mapRawObjectToRow(item as Record<string, unknown>, idx + 1);
      if (res.row) rows.push(res.row);
      else if (res.error) errors.push(res.error);
    });
    return { rows, errors };
  } catch {
    return { rows: [], errors: ['Invalid JSON file format.'] };
  }
}
