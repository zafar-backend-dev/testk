import crypto from 'node:crypto';
import type { AuditLogRecord } from '../types/database.types.ts';
import { DatabaseRepository } from '../repositories/database.repository.ts';

export interface AuditEventInput {
  actorType: AuditLogRecord['actorType'];
  actorId: string;
  actorEmail?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  ipAddress?: string;
  status?: AuditLogRecord['status'];
  details?: Record<string, unknown>;
}

export class AuditService {
  private readonly repo: DatabaseRepository;

  constructor(repo: DatabaseRepository) {
    this.repo = repo;
  }

  async log(event: AuditEventInput): Promise<void> {
    try {
      await this.repo.mutateDatabase((doc) => {
        const now = new Date().toISOString();
        const entry: AuditLogRecord = {
          id: `audit_${crypto.randomUUID().slice(0, 12)}`,
          createdAt: now,
          updatedAt: now,
          status: event.status ?? 'completed',
          actorType: event.actorType,
          actorId: event.actorId,
          actorEmail: event.actorEmail,
          action: event.action,
          resourceType: event.resourceType,
          resourceId: event.resourceId,
          ipAddress: event.ipAddress,
          details: event.details ?? {},
        };
        doc.audit_logs.unshift(entry);
        // Keep audit log bounded inside db.json so single file stays fast
        if (doc.audit_logs.length > 1000) {
          doc.audit_logs = doc.audit_logs.slice(0, 1000);
        }
        return { doc, result: entry.id };
      });
    } catch {
      // Do not crash primary operation if audit append fails on Drive transient error
    }
  }
}
