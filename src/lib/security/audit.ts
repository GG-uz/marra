import { query, type DbClient } from "@/lib/db/client";
import type { RoleCode } from "@/types/domain";

export interface AuditEntryInput {
  actorUserId: string | null;
  actorRole: RoleCode | string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
}

export async function writeAuditLog(
  entry: AuditEntryInput,
  tx?: DbClient
): Promise<void> {
  const sql = `
    INSERT INTO audit_logs (
      actor_user_id, actor_role, action, entity_type, entity_id,
      before_json, after_json, ip_address
    )
    VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)
  `;
  const params = [
    entry.actorUserId,
    entry.actorRole,
    entry.action,
    entry.entityType,
    entry.entityId,
    entry.before !== undefined ? JSON.stringify(entry.before) : null,
    entry.after !== undefined ? JSON.stringify(entry.after) : null,
    entry.ipAddress ?? null,
  ];

  if (tx) {
    await tx.query(sql, params);
  } else {
    await query(sql, params);
  }
}
