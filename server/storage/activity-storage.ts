import { type Activity, type InsertActivity, type ActivityAttachment, activities, activityAttachments, smsMessages } from "@shared/schema";
import { db } from "../db";
import { eq, sql } from "drizzle-orm";

// Helper to set the current user for audit logging
async function setAuditUser(userId: string | undefined): Promise<void> {
  if (userId) {
    await db.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
  }
}

export class ActivityStorage {
  async createActivity(userId: string, insertActivity: InsertActivity): Promise<Activity> {
    const activityData = { 
      ...insertActivity, 
      userId,
      verificationDate: insertActivity.verificationDate && insertActivity.verificationDate !== '' 
        ? insertActivity.verificationDate 
        : null
    };
    const [activity] = await db
      .insert(activities)
      .values(activityData)
      .returning();
    return activity;
  }

  async getActivity(userId: string, activityId: string): Promise<Activity | undefined> {
    const [activity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, activityId));
    
    if (!activity || activity.userId !== userId) return undefined;
    return activity;
  }

  async getActivityById(activityId: string): Promise<Activity | undefined> {
    const [activity] = await db
      .select()
      .from(activities)
      .where(eq(activities.id, activityId));
    
    return activity;
  }

  async getActivities(userId: string): Promise<(Activity & { suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] })[]> {
    const result = await db.execute(sql`
      SELECT 
        a.id,
        a.user_id,
        a.type,
        a.description,
        a.hours,
        a.activity_start_date,
        a.activity_end_date,
        a.source,
        a.created_at,
        a.fraud_flags,
        a.needs_review,
        a.organization_name,
        a.organization_type,
        a.organization_address,
        a.organization_phone,
        a.recipient_name,
        a.supervisor_name,
        a.supervisor_phone,
        a.supervisor_email,
        a.position_title,
        a.pay_rate,
        a.enrollee_comments,
        a.review_comments,
        a.verification_status,
        a.verification_date,
        a.verified_by,
        a.recording_s3_key,
        COALESCE(
          json_agg(
            json_build_object(
              'type', ua.alert_type,
              'severity', ua.severity,
              'details', ua.message,
              'confidence', ua.points
            ) ORDER BY ua.severity DESC, ua.created_at DESC
          ) FILTER (WHERE ua.id IS NOT NULL),
          '[]'::json
        ) as alert_flag_details,
        COUNT(ua.id) FILTER (WHERE ua.id IS NOT NULL) as flags_detected,
        SUM(ua.points) FILTER (WHERE ua.id IS NOT NULL) as suspicion_score
      FROM activities a
      LEFT JOIN user_alert_activities uaa ON a.id = uaa.activity_id
      LEFT JOIN user_alerts ua ON uaa.user_alert_id = ua.id
      WHERE a.user_id = ${userId}
      GROUP BY a.id, a.user_id, a.type, a.description, a.hours, a.activity_start_date, a.activity_end_date, a.source, a.created_at, a.fraud_flags, a.needs_review, a.organization_name, a.organization_type, a.organization_address, a.organization_phone, a.recipient_name, a.supervisor_name, a.supervisor_phone, a.supervisor_email, a.position_title, a.pay_rate, a.enrollee_comments, a.review_comments, a.verification_status, a.verification_date, a.verified_by, a.recording_s3_key
      ORDER BY a.activity_start_date DESC, a.created_at DESC
    `);
    
    return result.rows.map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      type: row.type,
      description: row.description,
      hours: row.hours,
      activityStartDate: row.activity_start_date,
      activityEndDate: row.activity_end_date,
      source: row.source,
      createdAt: row.created_at,
      fraudFlags: row.fraud_flags,
      needsReview: row.needs_review,
      organizationName: row.organization_name,
      organizationType: row.organization_type,
      organizationAddress: row.organization_address,
      organizationPhone: row.organization_phone,
      recipientName: row.recipient_name,
      supervisorName: row.supervisor_name,
      supervisorPhone: row.supervisor_phone,
      supervisorEmail: row.supervisor_email,
      positionTitle: row.position_title,
      payRate: row.pay_rate,
      enrolleeComments: row.enrollee_comments,
      reviewComments: row.review_comments,
      verificationStatus: row.verification_status,
      verificationDate: row.verification_date,
      verifiedBy: row.verified_by,
      recordingS3Key: row.recording_s3_key,
      suspicionScore: row.suspicion_score ?? undefined,
      flagsDetected: row.flags_detected ?? undefined,
      alertFlagDetails: Array.isArray(row.alert_flag_details) && row.alert_flag_details.length > 0 ? row.alert_flag_details : undefined,
    }));
  }

  async getActivitiesWithAttachments(userId: string): Promise<(Activity & { attachmentCount?: number })[]> {
    const result = await db
      .select({
        activity: activities,
        attachmentCount: sql<number>`COUNT(${activityAttachments.id})::int`
      })
      .from(activities)
      .leftJoin(activityAttachments, eq(activities.id, activityAttachments.activityId))
      .where(eq(activities.userId, userId))
      .groupBy(activities.id)
      .orderBy(sql`${activities.activityStartDate} DESC, ${activities.createdAt} DESC`);
    
    return result.map(row => ({
      ...row.activity,
      attachmentCount: row.attachmentCount > 0 ? row.attachmentCount : undefined
    }));
  }

  async getActivitiesForMonth(userId: string, year: number, month: number): Promise<(Activity & { attachmentCount?: number; firstAttachmentName?: string })[]> {
    const result = await db
      .select({
        activity: activities,
        attachmentCount: sql<number>`COUNT(${activityAttachments.id})::int`,
        firstAttachmentName: sql<string>`MIN(${activityAttachments.originalName})`
      })
      .from(activities)
      .leftJoin(activityAttachments, eq(activities.id, activityAttachments.activityId))
      .where(
        sql`${activities.userId} = ${userId} 
            AND EXTRACT(YEAR FROM ${activities.activityStartDate}) = ${year}
            AND EXTRACT(MONTH FROM ${activities.activityStartDate}) = ${month}`
      )
      .groupBy(activities.id)
      .orderBy(sql`${activities.activityStartDate} DESC, ${activities.createdAt} DESC`);
    
    return result.map(row => ({
      ...row.activity,
      attachmentCount: row.attachmentCount > 0 ? row.attachmentCount : undefined,
      firstAttachmentName: row.firstAttachmentName || undefined
    }));
  }

  async getActivitiesByDateRange(userId: string, startDate: Date, endDate: Date): Promise<Activity[]> {
    return await db
      .select()
      .from(activities)
      .where(
        sql`${activities.userId} = ${userId} AND ${activities.activityStartDate} >= ${startDate} AND ${activities.activityStartDate} <= ${endDate}`
      )
      .orderBy(sql`${activities.activityStartDate} DESC, ${activities.createdAt} DESC`);
  }

  async getActivitiesByMonth(userId: string, year: number, month: number): Promise<(Activity & { attachments?: ActivityAttachment[] })[]> {
    const result = await db.execute(sql`
      SELECT 
        a.*,
        COALESCE(
          json_agg(
            json_build_object(
              'id', att.id,
              'activityId', att.activity_id,
              'fileName', att.file_name,
              'originalName', att.original_name,
              'fileType', att.file_type,
              'fileSize', att.file_size,
              's3Key', att.s3_key,
              'uploadedAt', att.uploaded_at
            ) ORDER BY att.uploaded_at ASC
          ) FILTER (WHERE att.id IS NOT NULL),
          '[]'::json
        ) as attachments
      FROM activities a
      LEFT JOIN activity_attachments att ON a.id = att.activity_id
      WHERE a.user_id = ${userId}
        AND EXTRACT(YEAR FROM a.activity_start_date) = ${year}
        AND EXTRACT(MONTH FROM a.activity_start_date) = ${month}
      GROUP BY a.id
      ORDER BY a.activity_start_date DESC, a.created_at DESC
    `);

    return result.rows.map((row: any) => ({
      id: row.id,
      userId: row.user_id,
      type: row.type,
      description: row.description,
      hours: row.hours,
      activityStartDate: row.activity_start_date,
      activityEndDate: row.activity_end_date,
      source: row.source,
      createdAt: row.created_at,
      fraudFlags: row.fraud_flags || [],
      needsReview: row.needs_review,
      organizationName: row.organization_name,
      organizationType: row.organization_type,
      organizationAddress: row.organization_address,
      organizationPhone: row.organization_phone,
      recipientName: row.recipient_name,
      supervisorName: row.supervisor_name,
      supervisorPhone: row.supervisor_phone,
      supervisorEmail: row.supervisor_email,
      positionTitle: row.position_title,
      payRate: row.pay_rate,
      enrolleeComments: row.enrollee_comments,
      reviewComments: row.review_comments,
      verificationStatus: row.verification_status,
      verificationDate: row.verification_date,
      verifiedBy: row.verified_by,
      attachments: Array.isArray(row.attachments) && row.attachments.length > 0 ? row.attachments : undefined,
    }));
  }

  async getAvailableActivityMonths(userId: string): Promise<Array<{ year: number; month: number; count: number; monthName: string }>> {
    const results = await db.execute(sql`
      SELECT 
        DATE_PART('year', activity_start_date) as year,
        DATE_PART('month', activity_start_date) as month,
        COUNT(*) as count
      FROM activities 
      WHERE user_id = ${userId}
      GROUP BY DATE_PART('year', activity_start_date), DATE_PART('month', activity_start_date)
      ORDER BY year DESC, month DESC
    `);

    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December"
    ];

    return results.rows.map((row: any) => ({
      year: parseInt(row.year),
      month: parseInt(row.month),
      count: parseInt(row.count),
      monthName: monthNames[parseInt(row.month) - 1]
    }));
  }

  async updateActivity(userId: string, id: string, updates: Partial<InsertActivity>, changedByUserId?: string): Promise<Activity | undefined> {
    const processedUpdates: any = {};
    
    Object.keys(updates).forEach(key => {
      const value = (updates as any)[key];
      if (value !== undefined && value !== null && value !== '') {
        if (key === 'hours') {
          processedUpdates[key] = value.toString();
        } else {
          processedUpdates[key] = value;
        }
      }
    });
    
    // Set audit user for trigger to capture
    await setAuditUser(changedByUserId);
    
    const [updatedActivity] = await db
      .update(activities)
      .set(processedUpdates)
      .where(sql`${activities.id} = ${id} AND ${activities.userId} = ${userId}`)
      .returning();
    return updatedActivity || undefined;
  }

  async createActivityWithAudit(userId: string, insertActivity: InsertActivity, changedByUserId?: string): Promise<Activity> {
    // Set audit user for trigger to capture
    await setAuditUser(changedByUserId);
    
    return this.createActivity(userId, insertActivity);
  }

  async deleteActivity(userId: string, id: string, changedByUserId?: string): Promise<boolean> {
    // Set audit user for trigger to capture
    await setAuditUser(changedByUserId);
    
    const result = await db
      .delete(activities)
      .where(sql`${activities.id} = ${id} AND ${activities.userId} = ${userId}`)
      .returning();
    return result.length > 0;
  }
}

export const activityStorage = new ActivityStorage();
