import { db } from "../db";
import { documentIntakeJobs } from "@shared/schema";
import { eq, and, or, sql, desc, gt, gte, inArray } from "drizzle-orm";
import type { InsertDocumentIntakeJob, DocumentIntakeJob } from "@shared/schema";

export interface ListJobsOptions {
  apiKeyId?: string;
  state?: string;
  status?: string | string[];
  since?: Date;
  limit?: number;
  includeAcknowledged?: boolean;
  uploaderUserId?: string;
  uploaderType?: string;
  includeArchived?: boolean;
  includeArchivedWithStatusFilter?: boolean;
}

export interface UploaderInfo {
  userId: string | null;
  displayName: string;
  uploaderType: string;
  uploadCount: number;
}

export interface DocumentIntakeStorage {
  createDocumentIntakeJob(job: InsertDocumentIntakeJob): Promise<DocumentIntakeJob>;
  getDocumentIntakeJobByJobId(jobId: string): Promise<DocumentIntakeJob | null>;
  getDocumentIntakeJobByIdempotencyKey(apiKeyId: string, idempotencyKey: string): Promise<DocumentIntakeJob | null>;
  updateDocumentIntakeJob(jobId: string, updates: Partial<DocumentIntakeJob>): Promise<DocumentIntakeJob | null>;
  listDocumentIntakeJobs(options: ListJobsOptions): Promise<{ jobs: DocumentIntakeJob[]; total: number }>;
  acknowledgeDocumentIntakeJobs(jobIds: string[]): Promise<void>;
  getDistinctUploaders(state: string): Promise<UploaderInfo[]>;
}

export const documentIntakeStorage: DocumentIntakeStorage = {
  async createDocumentIntakeJob(job: InsertDocumentIntakeJob): Promise<DocumentIntakeJob> {
    const [created] = await db.insert(documentIntakeJobs).values(job).returning();
    return created;
  },

  async getDocumentIntakeJobByJobId(jobId: string): Promise<DocumentIntakeJob | null> {
    const [job] = await db
      .select()
      .from(documentIntakeJobs)
      .where(eq(documentIntakeJobs.jobId, jobId))
      .limit(1);
    return job || null;
  },

  async getDocumentIntakeJobByIdempotencyKey(apiKeyId: string, idempotencyKey: string): Promise<DocumentIntakeJob | null> {
    const [job] = await db
      .select()
      .from(documentIntakeJobs)
      .where(
        and(
          eq(documentIntakeJobs.apiKeyId, apiKeyId),
          eq(documentIntakeJobs.idempotencyKey, idempotencyKey)
        )
      )
      .limit(1);
    return job || null;
  },

  async updateDocumentIntakeJob(jobId: string, updates: Partial<DocumentIntakeJob>): Promise<DocumentIntakeJob | null> {
    const [updated] = await db
      .update(documentIntakeJobs)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(documentIntakeJobs.jobId, jobId))
      .returning();
    return updated || null;
  },

  async listDocumentIntakeJobs(options: ListJobsOptions): Promise<{ jobs: DocumentIntakeJob[]; total: number }> {
    const { apiKeyId, state, status, since, limit = 50, includeAcknowledged = false, uploaderUserId, uploaderType, includeArchived = false, includeArchivedWithStatusFilter = false } = options;
    
    const conditions = [];
    
    if (apiKeyId) {
      conditions.push(eq(documentIntakeJobs.apiKeyId, apiKeyId));
    }
    if (state) {
      conditions.push(eq(documentIntakeJobs.programState, state));
    }
    
    // Handle status filtering with optional OR for archived jobs
    // When includeArchivedWithStatusFilter is true, we want: (matches status) OR (is acknowledged/archived)
    if (status && includeArchivedWithStatusFilter) {
      const statusCondition = Array.isArray(status) 
        ? inArray(documentIntakeJobs.status, status)
        : eq(documentIntakeJobs.status, status);
      // Use OR: (status matches) OR (job is acknowledged/archived)
      conditions.push(or(
        statusCondition,
        sql`${documentIntakeJobs.acknowledgedAt} IS NOT NULL`
      ));
    } else if (status) {
      if (Array.isArray(status)) {
        conditions.push(inArray(documentIntakeJobs.status, status));
      } else {
        conditions.push(eq(documentIntakeJobs.status, status));
      }
    }
    
    if (since) {
      conditions.push(gte(documentIntakeJobs.createdAt, since));
    }
    if (uploaderUserId) {
      conditions.push(eq(documentIntakeJobs.uploaderUserId, uploaderUserId));
    }
    if (uploaderType) {
      conditions.push(eq(documentIntakeJobs.uploaderType, uploaderType));
    }
    // Exclude archived jobs unless explicitly requested
    if (!includeArchived) {
      conditions.push(sql`${documentIntakeJobs.status} != 'archived'`);
    }
    // Exclude expired jobs
    conditions.push(sql`(${documentIntakeJobs.expiresAt} IS NULL OR ${documentIntakeJobs.expiresAt} > NOW())`);
    // Exclude acknowledged jobs unless explicitly requested (but don't exclude if using OR logic above)
    if (!includeAcknowledged && !includeArchivedWithStatusFilter) {
      conditions.push(sql`${documentIntakeJobs.acknowledgedAt} IS NULL`);
    }
    
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    
    const jobs = await db
      .select()
      .from(documentIntakeJobs)
      .where(whereClause)
      .orderBy(desc(documentIntakeJobs.createdAt))
      .limit(Math.min(limit, 100));
    
    // Get total count
    const [countResult] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(documentIntakeJobs)
      .where(whereClause);
    
    return { jobs, total: countResult?.count || 0 };
  },

  async acknowledgeDocumentIntakeJobs(jobIds: string[]): Promise<void> {
    if (jobIds.length === 0) return;
    
    await db
      .update(documentIntakeJobs)
      .set({ acknowledgedAt: new Date() })
      .where(inArray(documentIntakeJobs.jobId, jobIds));
  },

  async getDistinctUploaders(state: string): Promise<UploaderInfo[]> {
    const results = await db
      .select({
        userId: documentIntakeJobs.uploaderUserId,
        displayName: documentIntakeJobs.uploaderDisplayName,
        uploaderType: documentIntakeJobs.uploaderType,
        uploadCount: sql<number>`count(*)::int`,
      })
      .from(documentIntakeJobs)
      .where(
        and(
          eq(documentIntakeJobs.programState, state),
          sql`${documentIntakeJobs.uploaderDisplayName} IS NOT NULL`
        )
      )
      .groupBy(
        documentIntakeJobs.uploaderUserId,
        documentIntakeJobs.uploaderDisplayName,
        documentIntakeJobs.uploaderType
      )
      .orderBy(desc(sql`count(*)`));

    return results.map(r => ({
      userId: r.userId,
      displayName: r.displayName || "Unknown",
      uploaderType: r.uploaderType || "unknown",
      uploadCount: r.uploadCount,
    }));
  },
};
