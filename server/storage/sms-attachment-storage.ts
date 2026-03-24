import { type SmsMessage, type ActivityAttachment, type InsertAttachment, smsMessages, activityAttachments } from "@shared/schema";
import { db } from "../db";
import { eq, sql } from "drizzle-orm";

export class SmsAttachmentStorage {
  async createSmsMessage(smsData: any): Promise<SmsMessage> {
    const [smsMessage] = await db
      .insert(smsMessages)
      .values({
        userId: smsData.userId || null,
        fromNumber: smsData.fromNumber,
        toNumber: smsData.toNumber,
        messageBody: smsData.messageBody,
        messageSid: smsData.messageSid,
        status: smsData.status,
        activityId: smsData.activityId || null,
        processed: smsData.processed || false,
        errorMessage: smsData.errorMessage || null,
      })
      .returning();
    return smsMessage;
  }

  async getSmsMessages(userId?: string): Promise<SmsMessage[]> {
    if (userId) {
      return await db
        .select()
        .from(smsMessages)
        .where(eq(smsMessages.userId, userId))
        .orderBy(sql`${smsMessages.createdAt} DESC`);
    }
    return await db
      .select()
      .from(smsMessages)
      .orderBy(sql`${smsMessages.createdAt} DESC`);
  }

  async updateSmsMessage(id: string, updates: any): Promise<SmsMessage | undefined> {
    const [updatedSmsMessage] = await db
      .update(smsMessages)
      .set(updates)
      .where(eq(smsMessages.id, id))
      .returning();
    return updatedSmsMessage || undefined;
  }

  async createAttachment(attachment: InsertAttachment): Promise<ActivityAttachment> {
    const [newAttachment] = await db
      .insert(activityAttachments)
      .values(attachment)
      .returning();
    return newAttachment;
  }

  async getAttachmentsByActivity(activityId: string): Promise<ActivityAttachment[]> {
    return await db
      .select()
      .from(activityAttachments)
      .where(eq(activityAttachments.activityId, activityId))
      .orderBy(sql`${activityAttachments.uploadedAt} DESC`);
  }

  async deleteAttachment(attachmentId: string): Promise<boolean> {
    try {
      const result = await db
        .delete(activityAttachments)
        .where(eq(activityAttachments.id, attachmentId));
      return (result.rowCount || 0) > 0;
    } catch (error) {
      console.error("Error deleting attachment:", error);
      return false;
    }
  }

  async getAttachment(attachmentId: string): Promise<ActivityAttachment | undefined> {
    const [attachment] = await db
      .select()
      .from(activityAttachments)
      .where(eq(activityAttachments.id, attachmentId));
    return attachment || undefined;
  }

  async updateAttachment(attachmentId: string, updates: Partial<InsertAttachment>): Promise<ActivityAttachment | undefined> {
    try {
      const [updatedAttachment] = await db
        .update(activityAttachments)
        .set(updates)
        .where(eq(activityAttachments.id, attachmentId))
        .returning();
      return updatedAttachment || undefined;
    } catch (error) {
      console.error("Error updating attachment:", error);
      return undefined;
    }
  }
}

export const smsAttachmentStorage = new SmsAttachmentStorage();
