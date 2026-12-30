import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { env } from './env';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext) ? ext : '.bin';
    const token = crypto.randomBytes(8).toString('hex');
    cb(null, `${Date.now()}-${token}${safeExt}`);
  },
});

export const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WEBP images and PDF files are allowed (max 5 MB).'));
    }
  },
});

const ALLOWED_EXCEL_EXTS = new Set(['.xlsx', '.csv']);

export const excelUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_EXCEL_EXTS.has(ext)) {
      cb(null, true);
    } else if (ext === '.xls') {
      cb(new Error('Legacy .xls format is not supported. Please save the file as .xlsx (Excel Workbook) or .csv and try again.'));
    } else {
      cb(new Error('Only Excel (.xlsx) or CSV (.csv) files are allowed (max 10 MB).'));
    }
  },
});
