import { escapeCsvField, parseCsvLine } from './kycCsv';

export type FacilityAssetType =
  | 'lift'
  | 'dg_set'
  | 'pump'
  | 'solar'
  | 'cctv'
  | 'ev_charger'
  | 'housekeeping'
  | 'stp';

export type FacilityAssetStatus = 'operational' | 'maintenance_due' | 'under_repair';

export interface FacilityAssetImportRow {
  assetName: string;
  assetType: FacilityAssetType;
  location: string;
  vendorName: string;
  amcExpiry: string;
  nextServiceDate: string;
  status: FacilityAssetStatus;
}

export const FACILITY_CSV_HEADERS = [
  'assetName',
  'assetType',
  'location',
  'vendorName',
  'amcExpiry',
  'nextServiceDate',
  'status',
] as const;

export function exportFacilityAssetsToCsv(records: FacilityAssetImportRow[]): string {
  const lines = [FACILITY_CSV_HEADERS.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.assetName,
        r.assetType,
        r.location,
        r.vendorName,
        r.amcExpiry,
        r.nextServiceDate,
        r.status,
      ]
        .map(escapeCsvField)
        .join(',')
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildFacilitySampleCsv(): string {
  const sample: FacilityAssetImportRow[] = [
    {
      assetName: 'Tower A Passenger Lift #1',
      assetType: 'lift',
      location: 'Tower A Core',
      vendorName: 'KONE Elevators AMC',
      amcExpiry: '2027-06-30',
      nextServiceDate: '2027-01-15',
      status: 'operational',
    },
    {
      assetName: '500 kVA Backup DG Set',
      assetType: 'dg_set',
      location: 'Basement Utility Yard',
      vendorName: 'Cummins Power Services',
      amcExpiry: '2027-03-31',
      nextServiceDate: '2027-01-05',
      status: 'maintenance_due',
    },
    {
      assetName: 'B2 EV Fast Charger Bay 1',
      assetType: 'ev_charger',
      location: 'Basement B2',
      vendorName: 'Tata Power EZ Charge',
      amcExpiry: '2027-12-31',
      nextServiceDate: '2027-02-10',
      status: 'operational',
    },
    {
      assetName: 'Podium & Clubhouse Housekeeping',
      assetType: 'housekeeping',
      location: 'Podium Level',
      vendorName: 'Sparkle Facility Team',
      amcExpiry: '2027-09-30',
      nextServiceDate: '2027-01-02',
      status: 'operational',
    },
  ];
  return exportFacilityAssetsToCsv(sample);
}

function normalizeHeader(h: string): string {
  return h.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeAssetType(raw: unknown): FacilityAssetType {
  const s = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (s.includes('lift') || s.includes('elev')) return 'lift';
  if (s.includes('dg') || s.includes('gen')) return 'dg_set';
  if (s.includes('pump') || s.includes('water')) return 'pump';
  if (s.includes('solar')) return 'solar';
  if (s.includes('cctv') || s.includes('cam')) return 'cctv';
  if (s.includes('ev') || s.includes('charg')) return 'ev_charger';
  if (s.includes('stp') || s.includes('sewage')) return 'stp';
  if (s.includes('house') || s.includes('clean')) return 'housekeeping';
  return 'housekeeping';
}

function normalizeStatus(raw: unknown): FacilityAssetStatus {
  const s = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
  if (s.includes('repair') || s.includes('down') || s.includes('broken')) return 'under_repair';
  if (s.includes('due') || s.includes('maint') || s.includes('pending')) return 'maintenance_due';
  return 'operational';
}

function mapRawAsset(obj: Record<string, unknown>, rowIndex: number): {
  row?: FacilityAssetImportRow;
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

  const assetName = pick('assetName', 'name', 'asset', 'title', 'zone');
  if (!assetName) {
    return { error: `Row ${rowIndex}: missing required assetName.` };
  }

  return {
    row: {
      assetName,
      assetType: normalizeAssetType(pick('assetType', 'type', 'category')),
      location: pick('location', 'area', 'tower', 'floor') || 'Common Area',
      vendorName: pick('vendorName', 'vendor', 'assignedTo', 'staff') || 'In-house Staff',
      amcExpiry: pick('amcExpiry', 'amc', 'amcDate') || '2027-03-31',
      nextServiceDate: pick('nextServiceDate', 'nextService', 'serviceDate') || '2027-01-15',
      status: normalizeStatus(pick('status', 'condition')),
    },
  };
}

export function parseFacilityImportCsv(rawText: string): {
  rows: FacilityAssetImportRow[];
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
  const rows: FacilityAssetImportRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    const parsed = mapRawAsset(obj, i + 1);
    if (parsed.row) rows.push(parsed.row);
    else if (parsed.error) errors.push(parsed.error);
  }
  return { rows, errors };
}

export function parseFacilityImportJson(rawText: string): {
  rows: FacilityAssetImportRow[];
  errors: string[];
} {
  try {
    const parsed = JSON.parse(String(rawText || '').trim()) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { records?: unknown[] }).records)
      ? (parsed as { records: unknown[] }).records
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { assets?: unknown[] }).assets)
      ? (parsed as { assets: unknown[] }).assets
      : null;

    if (!list) {
      return { rows: [], errors: ['JSON must be an array or { "records": [...] } / { "assets": [...] }.'] };
    }

    const rows: FacilityAssetImportRow[] = [];
    const errors: string[] = [];
    list.forEach((item, idx) => {
      if (!item || typeof item !== 'object') {
        errors.push(`Row ${idx + 1}: invalid asset object.`);
        return;
      }
      const res = mapRawAsset(item as Record<string, unknown>, idx + 1);
      if (res.row) rows.push(res.row);
      else if (res.error) errors.push(res.error);
    });
    return { rows, errors };
  } catch {
    return { rows: [], errors: ['Invalid JSON file format.'] };
  }
}
