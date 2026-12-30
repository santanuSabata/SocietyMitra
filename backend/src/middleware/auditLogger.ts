import { db, auditLogs } from '../../../src/db';
import { AuthRequest } from './auth';

export async function recordAuditLog(
  req: AuthRequest,
  params: {
    action: string;
    entityType: string;
    entityId?: number | null;
    summary: string;
    tenantId?: number | null;
  }
) {
  try {
    await db.insert(auditLogs).values({
      tenantId: params.tenantId ?? null,
      userId: req.user?.id ?? null,
      actorName: req.user?.name || 'System',
      actorRole: req.user?.role || 'system',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      summary: params.summary,
      ipAddress: (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || null,
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record:', (err as Error).message);
  }
}
