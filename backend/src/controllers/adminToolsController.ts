import fs from 'fs';
import path from 'path';
import { Request, Response } from 'express';
import {
  exportBillingReport,
  exportGateLogReport,
  exportParkingReport,
  exportHelpdeskReport,
  listExports,
} from '../services/exportService';
import { createDatabaseBackup, listBackups } from '../services/backupService';
import { env } from '../config/env';
import { HttpError } from '../middleware/errorHandler';

function safeResolve(baseDir: string, fileName: string): string {
  const cleaned = path.basename(fileName);
  const resolved = path.resolve(baseDir, cleaned);
  if (!resolved.startsWith(path.resolve(baseDir) + path.sep)) {
    throw new HttpError(400, 'Invalid file path');
  }
  return resolved;
}

export async function generateExport(req: Request, res: Response) {
  const type = String(req.params.type);
  let result;
  if (type === 'billing') result = await exportBillingReport();
  else if (type === 'gate') result = await exportGateLogReport();
  else if (type === 'parking') result = await exportParkingReport();
  else if (type === 'helpdesk') result = await exportHelpdeskReport();
  else throw new HttpError(400, 'Unknown report type. Use billing, gate, parking, or helpdesk.');

  res.status(201).json({
    ...result,
    downloadUrl: `/api/v1/reports/download/${encodeURIComponent(result.fileName)}`,
  });
}

export async function getExportsList(_req: Request, res: Response) {
  res.json({ files: listExports() });
}

export async function downloadExportFile(req: Request, res: Response) {
  const filePath = safeResolve(env.exportDir, String(req.params.filename));
  if (!fs.existsSync(filePath)) throw new HttpError(404, 'Export file not found');
  res.download(filePath);
}

export async function triggerBackup(_req: Request, res: Response) {
  const result = await createDatabaseBackup();
  res.status(201).json(result);
}

export async function getBackupsList(_req: Request, res: Response) {
  res.json({ files: listBackups() });
}

export async function downloadBackupFile(req: Request, res: Response) {
  const filePath = safeResolve(env.backupDir, String(req.params.filename));
  if (!fs.existsSync(filePath)) throw new HttpError(404, 'Backup file not found');
  res.download(filePath);
}
