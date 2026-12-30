import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

const candidateRoot = path.resolve(__dirname, '../../..');
const projectRoot = fs.existsSync(path.join(process.cwd(), 'frontend'))
  ? process.cwd()
  : fs.existsSync(path.join(candidateRoot, 'frontend'))
  ? candidateRoot
  : path.resolve(__dirname, '../../../../..');
dotenv.config({ path: path.join(projectRoot, '.env') });
dotenv.config();

const resolveDir = (dirEnv: string | undefined, fallback: string) => {
  const raw = dirEnv || fallback;
  return path.isAbsolute(raw) ? raw : path.resolve(projectRoot, raw);
};

export const env = {
  projectRoot,
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  databaseUrl:
    process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/societymitra',
  jwtSecret:
    process.env.JWT_SECRET || 'societymitra-dev-jwt-secret-change-in-production-min-32-chars',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  uploadDir: resolveDir(process.env.UPLOAD_DIR, './uploads'),
  exportDir: resolveDir(process.env.EXPORT_DIR, './exports'),
  backupDir: resolveDir(process.env.BACKUP_DIR, './private_backups'),
  societyName: process.env.DEFAULT_SOCIETY_NAME || 'Greenfield Heights CHS',
  freeVisitorParkingMinutes: Number(process.env.DEFAULT_FREE_VISITOR_PARKING_MINUTES || 120),
  visitorOvertimeRatePerHour: Number(process.env.DEFAULT_VISITOR_OVERTIME_RATE_PER_HOUR || 30),
  visitorOverstayMinutes: Number(process.env.DEFAULT_VISITOR_OVERSTAY_MINUTES || 240),
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  razorpayWebhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim(),
  superAdminEmail: (process.env.SUPER_ADMIN_EMAIL || 'superadmin@societymitra.in').trim(),
  smtpHost: (process.env.SMTP_HOST || '').trim(),
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: (process.env.SMTP_USER || '').trim(),
  smtpPass: (process.env.SMTP_PASS || '').trim(),
  smtpFrom: (process.env.SMTP_FROM || 'SocietyMitra Platform <no-reply@societymitra.in>').trim(),
};

for (const dir of [env.uploadDir, env.exportDir, env.backupDir]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
