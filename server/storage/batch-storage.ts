import { batchImportMappings, batchImportLogs, batchImportJobs } from "@shared/schema";
import { db } from "../db";
import { eq, sql, and } from "drizzle-orm";
import type { IBatchImportStorage } from "./interfaces";

export class BatchStorage implements IBatchImportStorage {
  async createBatchImportMapping(userId: string, mappingName: string, importType: string, columnMappings: Record<string, string>): Promise<any> {
    const [mapping] = await db.insert(batchImportMappings).values({
      userId,
      mappingName,
      importType,
      columnMappings,
    }).returning();
    return mapping;
  }

  async getBatchImportMappings(userId: string, importType?: string): Promise<any[]> {
    if (importType) {
      return await db.select().from(batchImportMappings)
        .where(and(
          eq(batchImportMappings.userId, userId),
          eq(batchImportMappings.importType, importType)
        ))
        .orderBy(sql`${batchImportMappings.createdAt} DESC`);
    }
    
    return await db.select().from(batchImportMappings)
      .where(eq(batchImportMappings.userId, userId))
      .orderBy(sql`${batchImportMappings.createdAt} DESC`);
  }

  async deleteBatchImportMapping(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(batchImportMappings)
      .where(and(
        eq(batchImportMappings.id, id),
        eq(batchImportMappings.userId, userId)
      ));
    return (result.rowCount ?? 0) > 0;
  }

  async createBatchImportLog(userId: string, logData: any): Promise<any> {
    const [log] = await db.insert(batchImportLogs).values({
      userId,
      ...logData,
    }).returning();
    return log;
  }

  async getBatchImportLogs(userId: string, importType?: string): Promise<any[]> {
    if (importType) {
      return await db.select().from(batchImportLogs)
        .where(and(
          eq(batchImportLogs.userId, userId),
          eq(batchImportLogs.importType, importType)
        ))
        .orderBy(sql`${batchImportLogs.createdAt} DESC`)
        .limit(50);
    }
    
    return await db.select().from(batchImportLogs)
      .where(eq(batchImportLogs.userId, userId))
      .orderBy(sql`${batchImportLogs.createdAt} DESC`)
      .limit(50);
  }

  async deleteBatchImportLog(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(batchImportLogs)
      .where(and(
        eq(batchImportLogs.id, id),
        eq(batchImportLogs.userId, userId)
      ));
    return (result.rowCount ?? 0) > 0;
  }

  async createBatchJob(jobData: { importType: string; s3FileKey: string; fileName: string; columnMapping: Record<string, string>; performedByUserId: string; assignedState?: string }): Promise<any> {
    const [job] = await db.insert(batchImportJobs).values({
      importType: jobData.importType,
      s3FileKey: jobData.s3FileKey,
      fileName: jobData.fileName,
      columnMapping: jobData.columnMapping,
      performedByUserId: jobData.performedByUserId,
      assignedState: jobData.assignedState,
      status: 'queued',
    }).returning();
    return job;
  }

  async getBatchJob(jobId: string): Promise<any> {
    const [job] = await db.select().from(batchImportJobs).where(eq(batchImportJobs.id, jobId));
    return job;
  }

  async updateBatchJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; totalRows?: number; successCount?: number; errorCount?: number; reportS3Key?: string; issuesS3Key?: string }): Promise<any> {
    const updateData: any = { status };
    if (updates) {
      if (updates.startedAt) updateData.startedAt = updates.startedAt;
      if (updates.completedAt) updateData.completedAt = updates.completedAt;
      if (updates.errorMessage) updateData.errorMessage = updates.errorMessage;
      if (updates.totalRows !== undefined) updateData.totalRows = updates.totalRows;
      if (updates.successCount !== undefined) updateData.successCount = updates.successCount;
      if (updates.errorCount !== undefined) updateData.errorCount = updates.errorCount;
      if (updates.reportS3Key) updateData.reportS3Key = updates.reportS3Key;
      if (updates.issuesS3Key) updateData.issuesS3Key = updates.issuesS3Key;
    }
    
    const [job] = await db
      .update(batchImportJobs)
      .set(updateData)
      .where(eq(batchImportJobs.id, jobId))
      .returning();
    return job;
  }

  async getUserBatchJobs(userId: string, limit = 50): Promise<any[]> {
    return await db
      .select()
      .from(batchImportJobs)
      .where(eq(batchImportJobs.performedByUserId, userId))
      .orderBy(sql`${batchImportJobs.createdAt} DESC`)
      .limit(limit);
  }

  async getQueuedBatchJobs(): Promise<any[]> {
    return await db
      .select()
      .from(batchImportJobs)
      .where(eq(batchImportJobs.status, 'queued'))
      .orderBy(sql`${batchImportJobs.createdAt} ASC`);
  }

  async deleteBatchJob(jobId: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(batchImportJobs)
      .where(and(
        eq(batchImportJobs.id, jobId),
        eq(batchImportJobs.performedByUserId, userId)
      ));
    return (result.rowCount ?? 0) > 0;
  }
}

export const batchStorage = new BatchStorage();
