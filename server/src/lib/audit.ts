import { AuditLog } from '../models/AuditLog.js';
import type { AuthUser } from '../types.js';

interface AuditInput {
  actor?: Pick<AuthUser, 'id' | 'name' | 'role'> | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown> | null;
}

/** Write an audit entry. Never throws: a failed audit write must not break the main action. */
export async function recordAudit(input: AuditInput): Promise<void> {
  try {
    await AuditLog.create({
      actor: input.actor?.id ?? null,
      actorName: input.actor?.name ?? 'System',
      actorRole: input.actor?.role ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      summary: input.summary.slice(0, 500),
      metadata: input.metadata ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}
