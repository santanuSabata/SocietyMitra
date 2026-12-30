import { Request, Response } from 'express';
import {
  DuplicateMode,
  ImportTarget,
  buildTemplateWorkbook,
  exportDirectoryWorkbook,
  processSocietyExcelImport,
} from '../services/societyImportService';
import { AuthRequest } from '../middleware/auth';
import { recordAuditLog } from '../middleware/auditLogger';
import { HttpError } from '../middleware/errorHandler';

const VALID_TARGETS = new Set<ImportTarget>(['all', 'towers', 'units', 'residents', 'vehicles']);
const VALID_DUP_MODES = new Set<DuplicateMode>(['skip', 'update']);

export async function downloadImportTemplate(_req: Request, res: Response) {
  const buffer = await buildTemplateWorkbook();
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', 'attachment; filename="SocietyMitra_Directory_Template.xlsx"');
  res.send(buffer);
}

export async function exportDirectoryExcel(_req: Request, res: Response) {
  const buffer = await exportDirectoryWorkbook();
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="SocietyMitra_Directory_${stamp}.xlsx"`
  );
  res.send(buffer);
}

export async function importSocietyExcel(req: AuthRequest, res: Response) {
  if (!req.file) {
    throw new HttpError(400, 'Please upload an Excel (.xlsx) or CSV (.csv) file.');
  }

  const rawTarget = String(req.body?.target || req.query.target || 'all').toLowerCase() as ImportTarget;
  const rawMode = String(req.body?.duplicateMode || req.query.duplicateMode || 'skip').toLowerCase() as DuplicateMode;
  const dryRunRaw = String(req.body?.dryRun ?? req.query.dryRun ?? 'false').toLowerCase();

  const target: ImportTarget = VALID_TARGETS.has(rawTarget) ? rawTarget : 'all';
  const duplicateMode: DuplicateMode = VALID_DUP_MODES.has(rawMode) ? rawMode : 'skip';
  const dryRun = dryRunRaw === 'true' || dryRunRaw === '1';

  let result;
  try {
    result = await processSocietyExcelImport({
      buffer: req.file.buffer,
      fileName: req.file.originalname,
      target,
      duplicateMode,
      dryRun,
    });
  } catch (err) {
    throw new HttpError(400, (err as Error).message || 'Could not parse uploaded spreadsheet.');
  }

  if (!dryRun) {
    await recordAuditLog(req, {
      action: 'SOCIETY_EXCEL_IMPORT',
      entityType: 'directory',
      summary: `Imported ${req.file.originalname} (${target}, mode: ${duplicateMode}): ${result.summary.created} created, ${result.summary.updated} updated, ${result.summary.skipped} skipped, ${result.summary.failed} failed`,
    });
  }

  res.json(result);
}
