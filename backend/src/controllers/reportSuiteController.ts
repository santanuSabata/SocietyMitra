import { Request, Response } from 'express';
import {
  REPORT_CATALOG,
  ReportKey,
  generateReportData,
  writeReportCsv,
  writeReportExcel,
  writeReportPdf,
} from '../services/reportEngine';
import { HttpError } from '../middleware/errorHandler';

const VALID_KEYS = new Set(REPORT_CATALOG.map((r) => r.key));

export async function getReportCatalog(_req: Request, res: Response) {
  res.json({ reports: REPORT_CATALOG });
}

export async function previewReport(req: Request, res: Response) {
  const key = String(req.params.key) as ReportKey;
  if (!VALID_KEYS.has(key)) throw new HttpError(400, 'Invalid report type.');
  const preset = String(req.query.preset || 'this_month');
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;

  const data = await generateReportData(key, preset, from, to);
  res.json(data);
}

export async function downloadFormattedReport(req: Request, res: Response) {
  const key = String(req.params.key) as ReportKey;
  const format = String(req.params.format || 'csv').toLowerCase();
  if (!VALID_KEYS.has(key)) throw new HttpError(400, 'Invalid report type.');
  if (!['csv', 'xlsx', 'pdf'].includes(format)) {
    throw new HttpError(400, 'Format must be csv, xlsx, or pdf.');
  }

  const preset = String(req.query.preset || 'this_month');
  const from = typeof req.query.from === 'string' ? req.query.from : undefined;
  const to = typeof req.query.to === 'string' ? req.query.to : undefined;

  const data = await generateReportData(key, preset, from, to);
  let out: { fileName: string; filePath: string };
  if (format === 'xlsx') out = await writeReportExcel(data);
  else if (format === 'pdf') out = await writeReportPdf(data);
  else out = writeReportCsv(data);

  res.download(out.filePath, out.fileName);
}
