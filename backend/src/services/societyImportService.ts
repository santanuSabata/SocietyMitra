import { Readable } from 'stream';
import ExcelJS from 'exceljs';
import { asc, eq } from 'drizzle-orm';
import { db, towers, units, residents, vehicles } from '../../../src/db';

export type ImportTarget = 'all' | 'towers' | 'units' | 'residents' | 'vehicles';
export type DuplicateMode = 'skip' | 'update';

export interface ImportRowError {
  sheet: string;
  row: number;
  message: string;
}

export interface EntityImportStats {
  sheet: string;
  totalRows: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  preview: Record<string, string | number | boolean | null>[];
}

export interface SocietyImportResult {
  dryRun: boolean;
  duplicateMode: DuplicateMode;
  target: ImportTarget;
  fileName: string;
  sheetsProcessed: string[];
  summary: {
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
  };
  entities: {
    towers: EntityImportStats;
    units: EntityImportStats;
    residents: EntityImportStats;
    vehicles: EntityImportStats;
  };
  errors: ImportRowError[];
}

const emptyStats = (sheet: string): EntityImportStats => ({
  sheet,
  totalRows: 0,
  created: 0,
  updated: 0,
  skipped: 0,
  failed: 0,
  preview: [],
});

// ==================== CELL & HEADER HELPERS ====================

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return '';
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text.trim();
    if (obj.result !== undefined) return cellToString(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part: { text?: string }) => part?.text || '').join('').trim();
    }
    if (typeof obj.hyperlink === 'string') {
      return obj.hyperlink.replace(/^mailto:/i, '').trim();
    }
  }
  return String(val).trim();
}

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseBoolean(raw: string): boolean {
  const s = raw.toLowerCase().trim();
  return ['true', 'yes', 'y', '1', 'primary'].includes(s);
}

function parseDateIso(raw: string): string | null {
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const dmy = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return null;
}

function mapOccupancyStatus(raw: string): 'owner_occupied' | 'tenant_occupied' | 'vacant' | null {
  const s = normalizeKey(raw);
  if (!s) return 'vacant';
  if (['owneroccupied', 'owner', 'selfoccupied', 'occupied'].includes(s)) return 'owner_occupied';
  if (['tenantoccupied', 'tenant', 'rented', 'leased'].includes(s)) return 'tenant_occupied';
  if (['vacant', 'empty', 'unoccupied'].includes(s)) return 'vacant';
  return null;
}

function mapRelation(raw: string): 'owner' | 'tenant' | 'family_member' | null {
  const s = normalizeKey(raw);
  if (!s) return 'owner';
  if (['owner', 'coowner', 'landlord'].includes(s)) return 'owner';
  if (['tenant', 'renter', 'lessee'].includes(s)) return 'tenant';
  if (['familymember', 'family', 'spouse', 'child', 'parent', 'member', 'dependent'].includes(s)) {
    return 'family_member';
  }
  return null;
}

function mapVehicleType(raw: string): 'car' | 'two_wheeler' | 'ev' | null {
  const s = normalizeKey(raw);
  if (!s) return null;
  if (['car', 'fourwheeler', '4wheeler', 'suv', 'sedan', 'hatchback'].includes(s)) return 'car';
  if (['twowheeler', '2wheeler', 'bike', 'scooter', 'motorcycle', 'scooty'].includes(s)) {
    return 'two_wheeler';
  }
  if (['ev', 'electric', 'electriccar', 'electricvehicle', 'evcar', 'evbike'].includes(s)) {
    return 'ev';
  }
  return null;
}

interface ParsedRow {
  rowNumber: number;
  data: Record<string, string>;
}

function getField(row: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const val = row[normalizeKey(alias)];
    if (val !== undefined && val !== '') return val;
  }
  return '';
}

function extractSheetRows(sheet: ExcelJS.Worksheet): ParsedRow[] {
  const rows: ParsedRow[] = [];
  const headerMap = new Map<number, string>();

  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (headerMap.size === 0) {
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const header = cellToString(cell.value);
        if (header) headerMap.set(colNumber, normalizeKey(header));
      });
      return;
    }

    const data: Record<string, string> = {};
    let hasValue = false;
    headerMap.forEach((key, colNumber) => {
      const value = cellToString(row.getCell(colNumber).value);
      if (value !== '') hasValue = true;
      data[key] = value;
    });

    if (hasValue) {
      rows.push({ rowNumber, data });
    }
  });

  return rows;
}

function detectSheetKind(name: string): Exclude<ImportTarget, 'all'> | null {
  const s = normalizeKey(name);
  if (s.includes('instruction') || s.includes('readme') || s.includes('guide')) return null;
  if (s.includes('tower') || s.includes('block') || s.includes('building') || s.includes('wing')) {
    return 'towers';
  }
  if (s.includes('unit') || s.includes('flat') || s.includes('apartment')) return 'units';
  if (s.includes('resident') || s.includes('member') || s.includes('owner') || s.includes('tenant')) {
    return 'residents';
  }
  if (s.includes('vehicle') || s.includes('car') || s.includes('bike') || s.includes('parking')) {
    return 'vehicles';
  }
  return null;
}

// ==================== TEMPLATE & EXPORT WORKBOOK ====================

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
  size: 11,
};

function styleHeaderRow(sheet: ExcelJS.Worksheet) {
  const row = sheet.getRow(1);
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
}

function addInstructionsSheet(workbook: ExcelJS.Workbook) {
  const sheet = workbook.addWorksheet('Instructions');
  sheet.columns = [
    { header: 'Sheet Name', key: 'sheet', width: 18 },
    { header: 'Required Columns', key: 'required', width: 48 },
    { header: 'Optional Columns & Valid Values', key: 'optional', width: 64 },
  ];
  styleHeaderRow(sheet);

  sheet.addRows([
    {
      sheet: 'Towers',
      required: 'Tower Name, Tower Code, Total Floors (1-100)',
      optional: 'Society Name (defaults to Greenfield Heights CHS). Duplicate check: Tower Code.',
    },
    {
      sheet: 'Units',
      required: 'Tower Code, Flat Number, Floor (0-100), Area SqFt (200-15000)',
      optional:
        'BHK Type (e.g. 1BHK/2BHK/3BHK/4BHK), Occupancy Status (owner_occupied | tenant_occupied | vacant), Intercom Ext, Monthly Parking Fee. Duplicate check: Flat Number.',
    },
    {
      sheet: 'Residents',
      required: 'Flat Number, Full Name, Phone (min 8 digits)',
      optional:
        'Relation (owner | tenant | family_member), Email, Is Primary (Yes/No), Move In Date (YYYY-MM-DD), Emergency Contact. Duplicate check: Flat Number + Phone.',
    },
    {
      sheet: 'Vehicles',
      required: 'Flat Number, Vehicle Type (car | two_wheeler | ev), Registration Number, Make Model',
      optional:
        'Color, Sticker Tag, RFID Tag. Duplicate check: Registration Number (uppercased automatically).',
    },
    {
      sheet: 'Import Order',
      required: 'Processed automatically: Towers → Units → Residents → Vehicles',
      optional:
        'You can keep only the sheets you want to upload, or upload a single-sheet .xlsx/.csv file by choosing its target tab in the Import modal.',
    },
  ]);

  sheet.eachRow((row, i) => {
    if (i > 1) {
      row.alignment = { wrapText: true, vertical: 'top' };
      row.height = 36;
    }
  });
}

export async function buildTemplateWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SocietyMitra';
  workbook.created = new Date();

  addInstructionsSheet(workbook);

  const towersSheet = workbook.addWorksheet('Towers');
  towersSheet.columns = [
    { header: 'Society Name', key: 'societyName', width: 26 },
    { header: 'Tower Name', key: 'name', width: 20 },
    { header: 'Tower Code', key: 'code', width: 14 },
    { header: 'Total Floors', key: 'totalFloors', width: 14 },
  ];
  towersSheet.addRows([
    { societyName: 'Greenfield Heights CHS', name: 'Tower G - Palm', code: 'G', totalFloors: 15 },
    { societyName: 'Greenfield Heights CHS', name: 'Tower H - Cedar', code: 'H', totalFloors: 12 },
  ]);
  styleHeaderRow(towersSheet);

  const unitsSheet = workbook.addWorksheet('Units');
  unitsSheet.columns = [
    { header: 'Tower Code', key: 'towerCode', width: 14 },
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Floor', key: 'floor', width: 10 },
    { header: 'Area SqFt', key: 'areaSqft', width: 12 },
    { header: 'BHK Type', key: 'bhkType', width: 12 },
    { header: 'Occupancy Status', key: 'occupancyStatus', width: 20 },
    { header: 'Intercom Ext', key: 'intercomExt', width: 14 },
    { header: 'Monthly Parking Fee', key: 'monthlyParkingFee', width: 20 },
  ];
  unitsSheet.addRows([
    {
      towerCode: 'G',
      flatNumber: 'G-101',
      floor: 1,
      areaSqft: 1280,
      bhkType: '2BHK',
      occupancyStatus: 'owner_occupied',
      intercomExt: '7101',
      monthlyParkingFee: 300,
    },
    {
      towerCode: 'G',
      flatNumber: 'G-102',
      floor: 1,
      areaSqft: 1650,
      bhkType: '3BHK',
      occupancyStatus: 'tenant_occupied',
      intercomExt: '7102',
      monthlyParkingFee: 500,
    },
  ]);
  styleHeaderRow(unitsSheet);

  const resSheet = workbook.addWorksheet('Residents');
  resSheet.columns = [
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Full Name', key: 'fullName', width: 24 },
    { header: 'Relation', key: 'relation', width: 16 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Is Primary', key: 'isPrimary', width: 12 },
    { header: 'Move In Date', key: 'moveInDate', width: 14 },
    { header: 'Emergency Contact', key: 'emergencyContact', width: 18 },
  ];
  resSheet.addRows([
    {
      flatNumber: 'G-101',
      fullName: 'Vikram Deshmukh',
      relation: 'owner',
      phone: '9820112233',
      email: 'vikram.deshmukh@example.com',
      isPrimary: 'Yes',
      moveInDate: '2026-01-15',
      emergencyContact: '9820112200',
    },
    {
      flatNumber: 'G-102',
      fullName: 'Ananya Nair',
      relation: 'tenant',
      phone: '9876543210',
      email: 'ananya.nair@example.com',
      isPrimary: 'Yes',
      moveInDate: '2026-03-01',
      emergencyContact: '9876543200',
    },
  ]);
  styleHeaderRow(resSheet);

  const vehSheet = workbook.addWorksheet('Vehicles');
  vehSheet.columns = [
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Vehicle Type', key: 'vehicleType', width: 16 },
    { header: 'Registration Number', key: 'registrationNumber', width: 20 },
    { header: 'Make Model', key: 'makeModel', width: 22 },
    { header: 'Color', key: 'color', width: 14 },
    { header: 'Sticker Tag', key: 'stickerTag', width: 16 },
    { header: 'RFID Tag', key: 'rfidTag', width: 18 },
  ];
  vehSheet.addRows([
    {
      flatNumber: 'G-101',
      vehicleType: 'car',
      registrationNumber: 'MH12XY4321',
      makeModel: 'Hyundai Creta',
      color: 'White',
      stickerTag: 'STK-G101-1',
      rfidTag: 'RFID-G101-1',
    },
    {
      flatNumber: 'G-102',
      vehicleType: 'ev',
      registrationNumber: 'MH12EV9090',
      makeModel: 'Tata Nexon EV',
      color: 'Teal',
      stickerTag: 'STK-G102-1',
      rfidTag: 'RFID-G102-1',
    },
  ]);
  styleHeaderRow(vehSheet);

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export async function exportDirectoryWorkbook(): Promise<Buffer> {
  const [towerRows, unitRows, residentRows, vehicleRows] = await Promise.all([
    db.select().from(towers).orderBy(asc(towers.code)),
    db
      .select({
        towerCode: towers.code,
        flatNumber: units.flatNumber,
        floor: units.floor,
        areaSqft: units.areaSqft,
        bhkType: units.bhkType,
        occupancyStatus: units.occupancyStatus,
        intercomExt: units.intercomExt,
        monthlyParkingFee: units.monthlyParkingFee,
      })
      .from(units)
      .innerJoin(towers, eq(units.towerId, towers.id))
      .orderBy(asc(units.flatNumber)),
    db
      .select({
        flatNumber: units.flatNumber,
        fullName: residents.fullName,
        relation: residents.relation,
        phone: residents.phone,
        email: residents.email,
        isPrimary: residents.isPrimary,
        moveInDate: residents.moveInDate,
        emergencyContact: residents.emergencyContact,
      })
      .from(residents)
      .innerJoin(units, eq(residents.unitId, units.id))
      .orderBy(asc(units.flatNumber), asc(residents.fullName)),
    db
      .select({
        flatNumber: units.flatNumber,
        vehicleType: vehicles.vehicleType,
        registrationNumber: vehicles.registrationNumber,
        makeModel: vehicles.makeModel,
        color: vehicles.color,
        stickerTag: vehicles.stickerTag,
        rfidTag: vehicles.rfidTag,
      })
      .from(vehicles)
      .innerJoin(units, eq(vehicles.unitId, units.id))
      .orderBy(asc(units.flatNumber), asc(vehicles.registrationNumber)),
  ]);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'SocietyMitra';
  workbook.created = new Date();

  const towersSheet = workbook.addWorksheet('Towers');
  towersSheet.columns = [
    { header: 'Society Name', key: 'societyName', width: 26 },
    { header: 'Tower Name', key: 'name', width: 24 },
    { header: 'Tower Code', key: 'code', width: 14 },
    { header: 'Total Floors', key: 'totalFloors', width: 14 },
  ];
  towersSheet.addRows(
    towerRows.map((t) => ({
      societyName: t.societyName,
      name: t.name,
      code: t.code,
      totalFloors: t.totalFloors,
    }))
  );
  styleHeaderRow(towersSheet);

  const unitsSheet = workbook.addWorksheet('Units');
  unitsSheet.columns = [
    { header: 'Tower Code', key: 'towerCode', width: 14 },
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Floor', key: 'floor', width: 10 },
    { header: 'Area SqFt', key: 'areaSqft', width: 12 },
    { header: 'BHK Type', key: 'bhkType', width: 12 },
    { header: 'Occupancy Status', key: 'occupancyStatus', width: 20 },
    { header: 'Intercom Ext', key: 'intercomExt', width: 14 },
    { header: 'Monthly Parking Fee', key: 'monthlyParkingFee', width: 20 },
  ];
  unitsSheet.addRows(
    unitRows.map((u) => ({
      ...u,
      intercomExt: u.intercomExt || '',
      monthlyParkingFee: Number(u.monthlyParkingFee),
    }))
  );
  styleHeaderRow(unitsSheet);

  const resSheet = workbook.addWorksheet('Residents');
  resSheet.columns = [
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Full Name', key: 'fullName', width: 24 },
    { header: 'Relation', key: 'relation', width: 16 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Is Primary', key: 'isPrimary', width: 12 },
    { header: 'Move In Date', key: 'moveInDate', width: 14 },
    { header: 'Emergency Contact', key: 'emergencyContact', width: 18 },
  ];
  resSheet.addRows(
    residentRows.map((r) => ({
      ...r,
      email: r.email || '',
      isPrimary: r.isPrimary ? 'Yes' : 'No',
      moveInDate: r.moveInDate || '',
      emergencyContact: r.emergencyContact || '',
    }))
  );
  styleHeaderRow(resSheet);

  const vehSheet = workbook.addWorksheet('Vehicles');
  vehSheet.columns = [
    { header: 'Flat Number', key: 'flatNumber', width: 14 },
    { header: 'Vehicle Type', key: 'vehicleType', width: 16 },
    { header: 'Registration Number', key: 'registrationNumber', width: 20 },
    { header: 'Make Model', key: 'makeModel', width: 22 },
    { header: 'Color', key: 'color', width: 14 },
    { header: 'Sticker Tag', key: 'stickerTag', width: 16 },
    { header: 'RFID Tag', key: 'rfidTag', width: 18 },
  ];
  vehSheet.addRows(
    vehicleRows.map((v) => ({
      ...v,
      color: v.color || '',
      stickerTag: v.stickerTag || '',
      rfidTag: v.rfidTag || '',
    }))
  );
  styleHeaderRow(vehSheet);

  addInstructionsSheet(workbook);

  const buf = await workbook.xlsx.writeBuffer();
  return Buffer.from(buf);
}

// ==================== IMPORT ENGINE ====================

export async function processSocietyExcelImport(options: {
  buffer: Buffer;
  fileName: string;
  target: ImportTarget;
  duplicateMode: DuplicateMode;
  dryRun: boolean;
}): Promise<SocietyImportResult> {
  const { buffer, fileName, target, duplicateMode, dryRun } = options;

  const workbook = new ExcelJS.Workbook();
  const isCsv = fileName.toLowerCase().endsWith('.csv');

  if (isCsv) {
    if (target === 'all') {
      throw new Error(
        'For CSV files, please select a specific target tab (Towers, Units, Residents, or Vehicles). Use .xlsx for multi-sheet uploads.'
      );
    }
    const stream = Readable.from(buffer);
    await workbook.csv.read(stream, { sheetName: target });
  } else {
    // Load Uint8Array/ArrayBuffer safely for exceljs typings
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  }

  const sheetGroups: Record<Exclude<ImportTarget, 'all'>, ExcelJS.Worksheet[]> = {
    towers: [],
    units: [],
    residents: [],
    vehicles: [],
  };

  if (target !== 'all') {
    const matched = workbook.worksheets.find((ws) => detectSheetKind(ws.name) === target);
    const chosen = matched || workbook.worksheets[0];
    if (chosen) sheetGroups[target].push(chosen);
  } else {
    for (const ws of workbook.worksheets) {
      const kind = detectSheetKind(ws.name);
      if (kind) sheetGroups[kind].push(ws);
    }
  }

  const entities = {
    towers: emptyStats('Towers'),
    units: emptyStats('Units'),
    residents: emptyStats('Residents'),
    vehicles: emptyStats('Vehicles'),
  };
  const errors: ImportRowError[] = [];
  const sheetsProcessed: string[] = [];

  // Load existing lookups
  const existingTowers = await db.select().from(towers);
  const towerByCode = new Map<string, number>();
  const towerNameByCode = new Map<string, string>();
  for (const t of existingTowers) {
    towerByCode.set(t.code.toUpperCase(), t.id);
    towerNameByCode.set(t.code.toUpperCase(), t.name);
  }

  const existingUnits = await db.select().from(units);
  const unitByFlat = new Map<string, number>();
  for (const u of existingUnits) {
    unitByFlat.set(u.flatNumber.toUpperCase(), u.id);
  }

  const existingResidents = await db.select().from(residents);
  const residentByKey = new Map<string, number>();
  for (const r of existingResidents) {
    const cleanPhone = r.phone.replace(/\D/g, '');
    residentByKey.set(`${r.unitId}:${cleanPhone}`, r.id);
  }

  const existingVehicles = await db.select().from(vehicles);
  const vehicleByReg = new Map<string, number>();
  for (const v of existingVehicles) {
    vehicleByReg.set(v.registrationNumber.toUpperCase().replace(/[\s-]+/g, ''), v.id);
  }

  // ---- 1. TOWERS ----
  let tempTowerId = -1;
  for (const ws of sheetGroups.towers) {
    sheetsProcessed.push(ws.name);
    const parsedRows = extractSheetRows(ws);
    for (const { rowNumber, data } of parsedRows) {
      entities.towers.totalRows += 1;
      const societyName = getField(data, ['Society Name', 'society']) || 'Greenfield Heights CHS';
      const name = getField(data, ['Tower Name', 'Block Name', 'Wing Name', 'name']);
      const code = getField(data, ['Tower Code', 'Block Code', 'Wing', 'code']).toUpperCase();
      const floorsRaw = getField(data, ['Total Floors', 'Floors', 'total_floors']);
      const totalFloors = parseNumber(floorsRaw) ?? 0;

      if (!name || name.length < 2) {
        entities.towers.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: 'Tower Name is required (min 2 chars).' });
        continue;
      }
      if (!code || code.length > 16) {
        entities.towers.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: 'Tower Code is required (max 16 chars).' });
        continue;
      }
      if (!Number.isInteger(totalFloors) || totalFloors < 1 || totalFloors > 100) {
        entities.towers.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Total Floors "${floorsRaw}" (must be integer 1–100).` });
        continue;
      }

      if (entities.towers.preview.length < 5) {
        entities.towers.preview.push({ societyName, name, code, totalFloors });
      }

      const existingId = towerByCode.get(code);
      try {
        if (existingId !== undefined) {
          if (duplicateMode === 'update') {
            if (!dryRun && existingId > 0) {
              await db
                .update(towers)
                .set({ societyName, name, totalFloors })
                .where(eq(towers.id, existingId));
            }
            entities.towers.updated += 1;
          } else {
            entities.towers.skipped += 1;
          }
        } else {
          if (dryRun) {
            towerByCode.set(code, tempTowerId--);
          } else {
            const [created] = await db
              .insert(towers)
              .values({ societyName, name, code, totalFloors })
              .returning();
            towerByCode.set(code, created.id);
          }
          entities.towers.created += 1;
        }
      } catch (err) {
        entities.towers.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: (err as Error).message });
      }
    }
  }

  // ---- 2. UNITS ----
  let tempUnitId = -1;
  for (const ws of sheetGroups.units) {
    sheetsProcessed.push(ws.name);
    const parsedRows = extractSheetRows(ws);
    for (const { rowNumber, data } of parsedRows) {
      entities.units.totalRows += 1;
      const towerCode = getField(data, ['Tower Code', 'Tower', 'Block', 'Wing']).toUpperCase();
      const flatNumber = getField(data, ['Flat Number', 'Flat No', 'Flat #', 'Flat', 'Unit', 'Unit Number']).toUpperCase();
      const floorRaw = getField(data, ['Floor', 'Floor No', 'Floor Number']);
      const areaRaw = getField(data, ['Area SqFt', 'Area', 'Super Built Up Area', 'Carpet Area', 'SqFt']);
      const bhkType = getField(data, ['BHK Type', 'BHK', 'Config', 'Configuration', 'Type']) || '2BHK';
      const occRaw = getField(data, ['Occupancy Status', 'Occupancy', 'Status']);
      const intercomExt = getField(data, ['Intercom Ext', 'Intercom', 'Extension']) || null;
      const parkingRaw = getField(data, ['Monthly Parking Fee', 'Parking Fee', 'Parking']);

      const towerId = towerByCode.get(towerCode);
      const floor = parseNumber(floorRaw);
      const areaSqft = parseNumber(areaRaw);
      const occupancyStatus = mapOccupancyStatus(occRaw);
      const monthlyParkingFee = parkingRaw ? parseNumber(parkingRaw) : 300;

      if (!towerCode || towerId === undefined) {
        entities.units.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Tower Code "${towerCode}" not found. Add it in the Towers sheet or create it first.`,
        });
        continue;
      }
      if (!flatNumber || flatNumber.length > 24) {
        entities.units.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: 'Flat Number is required (max 24 chars).' });
        continue;
      }
      if (floor === null || !Number.isInteger(floor) || floor < 0 || floor > 100) {
        entities.units.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Floor "${floorRaw}" (0–100).` });
        continue;
      }
      if (areaSqft === null || areaSqft < 200 || areaSqft > 15000) {
        entities.units.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Area SqFt "${areaRaw}" (200–15000).` });
        continue;
      }
      if (!occupancyStatus) {
        entities.units.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Invalid Occupancy Status "${occRaw}". Use owner_occupied, tenant_occupied, or vacant.`,
        });
        continue;
      }
      if (monthlyParkingFee === null || monthlyParkingFee < 0) {
        entities.units.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Monthly Parking Fee "${parkingRaw}".` });
        continue;
      }

      if (entities.units.preview.length < 5) {
        entities.units.preview.push({
          towerCode,
          flatNumber,
          floor,
          areaSqft: Math.round(areaSqft),
          bhkType,
          occupancyStatus,
          monthlyParkingFee,
        });
      }

      const existingId = unitByFlat.get(flatNumber);
      try {
        if (existingId !== undefined) {
          if (duplicateMode === 'update') {
            if (!dryRun && existingId > 0) {
              await db
                .update(units)
                .set({
                  towerId,
                  floor,
                  areaSqft: Math.round(areaSqft),
                  bhkType,
                  occupancyStatus,
                  intercomExt,
                  monthlyParkingFee: monthlyParkingFee.toFixed(2),
                })
                .where(eq(units.id, existingId));
            }
            entities.units.updated += 1;
          } else {
            entities.units.skipped += 1;
          }
        } else {
          if (dryRun) {
            unitByFlat.set(flatNumber, tempUnitId--);
          } else {
            const [created] = await db
              .insert(units)
              .values({
                towerId,
                flatNumber,
                floor,
                areaSqft: Math.round(areaSqft),
                bhkType,
                occupancyStatus,
                intercomExt,
                monthlyParkingFee: monthlyParkingFee.toFixed(2),
              })
              .returning();
            unitByFlat.set(flatNumber, created.id);
          }
          entities.units.created += 1;
        }
      } catch (err) {
        entities.units.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: (err as Error).message });
      }
    }
  }

  // ---- 3. RESIDENTS ----
  for (const ws of sheetGroups.residents) {
    sheetsProcessed.push(ws.name);
    const parsedRows = extractSheetRows(ws);
    for (const { rowNumber, data } of parsedRows) {
      entities.residents.totalRows += 1;
      const flatNumber = getField(data, ['Flat Number', 'Flat No', 'Flat #', 'Flat', 'Unit']).toUpperCase();
      const fullName = getField(data, ['Full Name', 'Resident Name', 'Name']);
      const relationRaw = getField(data, ['Relation', 'Role', 'Type', 'Resident Type']);
      const phone = getField(data, ['Phone', 'Mobile', 'Phone Number', 'Mobile Number', 'Contact']);
      const emailRaw = getField(data, ['Email', 'Email Address', 'Mail']);
      const isPrimary = parseBoolean(getField(data, ['Is Primary', 'Primary']));
      const moveInRaw = getField(data, ['Move In Date', 'MoveIn', 'Move In']);
      const emergencyContact = getField(data, ['Emergency Contact', 'Emergency Phone']) || null;

      const unitId = unitByFlat.get(flatNumber);
      const relation = mapRelation(relationRaw);
      const cleanPhone = phone.replace(/\D/g, '');
      const moveInDate = parseDateIso(moveInRaw);

      if (!flatNumber || unitId === undefined) {
        entities.residents.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Flat Number "${flatNumber}" not found. Add it in the Units sheet or create it first.`,
        });
        continue;
      }
      if (!fullName || fullName.length < 2) {
        entities.residents.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: 'Full Name is required (min 2 chars).' });
        continue;
      }
      if (!cleanPhone || cleanPhone.length < 8) {
        entities.residents.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Phone "${phone}" (min 8 digits).` });
        continue;
      }
      if (!relation) {
        entities.residents.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Invalid Relation "${relationRaw}". Use owner, tenant, or family_member.`,
        });
        continue;
      }
      if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
        entities.residents.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: `Invalid Email "${emailRaw}".` });
        continue;
      }
      if (moveInRaw && !moveInDate) {
        entities.residents.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Invalid Move In Date "${moveInRaw}". Use YYYY-MM-DD.`,
        });
        continue;
      }

      if (entities.residents.preview.length < 5) {
        entities.residents.preview.push({
          flatNumber,
          fullName,
          relation,
          phone,
          email: emailRaw || null,
          isPrimary,
        });
      }

      const dupKey = `${unitId}:${cleanPhone}`;
      const existingId = residentByKey.get(dupKey);
      try {
        if (existingId !== undefined) {
          if (duplicateMode === 'update') {
            if (!dryRun && existingId > 0) {
              await db
                .update(residents)
                .set({
                  fullName,
                  relation,
                  phone,
                  email: emailRaw || null,
                  isPrimary,
                  moveInDate,
                  emergencyContact,
                })
                .where(eq(residents.id, existingId));
            }
            entities.residents.updated += 1;
          } else {
            entities.residents.skipped += 1;
          }
        } else {
          if (dryRun) {
            residentByKey.set(dupKey, -1);
          } else {
            const [created] = await db
              .insert(residents)
              .values({
                unitId,
                fullName,
                relation,
                phone,
                email: emailRaw || null,
                isPrimary,
                moveInDate,
                emergencyContact,
              })
              .returning();
            residentByKey.set(dupKey, created.id);
          }
          entities.residents.created += 1;
        }
      } catch (err) {
        entities.residents.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: (err as Error).message });
      }
    }
  }

  // ---- 4. VEHICLES ----
  for (const ws of sheetGroups.vehicles) {
    sheetsProcessed.push(ws.name);
    const parsedRows = extractSheetRows(ws);
    for (const { rowNumber, data } of parsedRows) {
      entities.vehicles.totalRows += 1;
      const flatNumber = getField(data, ['Flat Number', 'Flat No', 'Flat #', 'Flat', 'Unit']).toUpperCase();
      const typeRaw = getField(data, ['Vehicle Type', 'Type', 'Category']);
      const registrationNumber = getField(data, [
        'Registration Number',
        'Reg Number',
        'Reg No',
        'Vehicle Number',
        'Vehicle No',
        'Number Plate',
        'Plate',
      ])
        .toUpperCase()
        .replace(/\s+/g, ' ')
        .trim();
      const regLookupKey = registrationNumber.replace(/[\s-]+/g, '');
      const makeModel = getField(data, ['Make Model', 'Make / Model', 'Model', 'Brand', 'Vehicle Name']);
      const color = getField(data, ['Color', 'Colour']) || null;
      const stickerTag = getField(data, ['Sticker Tag', 'Sticker', 'Sticker No']) || null;
      const rfidTag = getField(data, ['RFID Tag', 'RFID', 'Fastag', 'Tag']) || null;

      const unitId = unitByFlat.get(flatNumber);
      const vehicleType = mapVehicleType(typeRaw);

      if (!flatNumber || unitId === undefined) {
        entities.vehicles.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Flat Number "${flatNumber}" not found. Add it in the Units sheet or create it first.`,
        });
        continue;
      }
      if (!vehicleType) {
        entities.vehicles.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Invalid Vehicle Type "${typeRaw}". Use car, two_wheeler, or ev.`,
        });
        continue;
      }
      if (!registrationNumber || registrationNumber.length < 4 || registrationNumber.length > 32) {
        entities.vehicles.failed += 1;
        errors.push({
          sheet: ws.name,
          row: rowNumber,
          message: `Invalid Registration Number "${registrationNumber}" (4–32 chars).`,
        });
        continue;
      }
      if (!makeModel || makeModel.length < 2) {
        entities.vehicles.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: 'Make Model is required (min 2 chars).' });
        continue;
      }

      if (entities.vehicles.preview.length < 5) {
        entities.vehicles.preview.push({
          flatNumber,
          vehicleType,
          registrationNumber,
          makeModel,
          color,
          rfidTag,
        });
      }

      const existingId = vehicleByReg.get(regLookupKey);
      try {
        if (existingId !== undefined) {
          if (duplicateMode === 'update') {
            if (!dryRun && existingId > 0) {
              await db
                .update(vehicles)
                .set({
                  unitId,
                  vehicleType,
                  makeModel,
                  color,
                  stickerTag,
                  rfidTag,
                })
                .where(eq(vehicles.id, existingId));
            }
            entities.vehicles.updated += 1;
          } else {
            entities.vehicles.skipped += 1;
          }
        } else {
          if (dryRun) {
            vehicleByReg.set(regLookupKey, -1);
          } else {
            const [created] = await db
              .insert(vehicles)
              .values({
                unitId,
                vehicleType,
                registrationNumber,
                makeModel,
                color,
                stickerTag,
                rfidTag,
              })
              .returning();
            vehicleByReg.set(regLookupKey, created.id);
          }
          entities.vehicles.created += 1;
        }
      } catch (err) {
        entities.vehicles.failed += 1;
        errors.push({ sheet: ws.name, row: rowNumber, message: (err as Error).message });
      }
    }
  }

  if (sheetsProcessed.length === 0) {
    throw new Error(
      'No recognizable sheets found. Use sheet names like Towers, Units, Residents, or Vehicles — or select a specific target tab.'
    );
  }

  const allStats = Object.values(entities);
  const summary = {
    totalRows: allStats.reduce((s, x) => s + x.totalRows, 0),
    created: allStats.reduce((s, x) => s + x.created, 0),
    updated: allStats.reduce((s, x) => s + x.updated, 0),
    skipped: allStats.reduce((s, x) => s + x.skipped, 0),
    failed: allStats.reduce((s, x) => s + x.failed, 0),
  };

  return {
    dryRun,
    duplicateMode,
    target,
    fileName,
    sheetsProcessed,
    summary,
    entities,
    errors,
  };
}
