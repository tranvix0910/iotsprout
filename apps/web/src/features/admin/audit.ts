import type { Db } from "@/db";
import { auditLog } from "@/db/schema";

/** A database or a transaction, so audit rows commit together with the action they record. */
export type Tx = Pick<Db, "insert" | "update" | "delete" | "select">;

export interface AuditEntry {
  actorId: string;
  action: string;
  targetUserId?: string | null;
  /** "project:<uuid>" or "report:<uuid>". */
  target?: string | null;
  reason: string;
  /** Ids and settings only: no names or email addresses (see the audit_log comment). */
  details?: Record<string, string | number | boolean | null>;
}

export async function logAction(db: Tx, e: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorId: e.actorId,
    action: e.action,
    targetUserId: e.targetUserId ?? null,
    target: e.target ?? null,
    reason: e.reason,
    details: e.details ?? null,
  });
}
