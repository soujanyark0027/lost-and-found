import { getStore } from '../db/index.ts';
import type { AuditLogRecord } from '../db/types.ts';

interface AuditInput {
  actorUserId: string;
  actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
  action: string;
  targetType: AuditLogRecord['targetType'];
  targetId: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await getStore().createAuditLog({
      actorUserId: input.actorUserId,
      actorRole: input.actorRole,
      action: input.action,
      targetType: input.targetType,
      targetId: String(input.targetId),
      metadata: input.metadata || {},
    });
  } catch (err) {
    console.error('[FINDIT] Failed to record audit log:', err instanceof Error ? err.message : 'Error');
  }
}
