import {
  medicaidExemptions,
  userExemptionHistory,
  userExemptionAttachments,
  exemptionNotes,
  users,
  enrollees,
  caseManagers,
  redeterminationReviews,
  redeterminationReviewNotes,
  type MedicaidExemption,
  type InsertMedicaidExemption,
  type UserExemptionHistory,
  type InsertUserExemptionHistory,
  type UserExemptionAttachment,
  type InsertUserExemptionAttachment,
  type ExemptionNote,
  type InsertExemptionNote,
} from "@shared/schema";
import { db } from "../db";
import { eq, sql, and, isNull, inArray } from "drizzle-orm";
import type { IExemptionStorage } from "./interfaces";

export class ExemptionStorage implements IExemptionStorage {
  async getAllMedicaidExemptions(): Promise<MedicaidExemption[]> {
    const exemptions = await db
      .select()
      .from(medicaidExemptions)
      .orderBy(medicaidExemptions.sortOrder);
    return exemptions;
  }

  async getActiveMedicaidExemptions(): Promise<MedicaidExemption[]> {
    const exemptions = await db
      .select()
      .from(medicaidExemptions)
      .where(eq(medicaidExemptions.isActive, true))
      .orderBy(medicaidExemptions.sortOrder);
    return exemptions;
  }

  async createMedicaidExemption(exemption: InsertMedicaidExemption): Promise<MedicaidExemption> {
    const [newExemption] = await db
      .insert(medicaidExemptions)
      .values({
        exemptionName: exemption.exemptionName,
        description: exemption.description || null,
        isActive: exemption.isActive ?? true,
        sortOrder: exemption.sortOrder ?? 0,
      })
      .returning();
    return newExemption;
  }

  async updateMedicaidExemption(id: string, updates: Partial<InsertMedicaidExemption>): Promise<MedicaidExemption | undefined> {
    const [updatedExemption] = await db
      .update(medicaidExemptions)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(medicaidExemptions.id, id))
      .returning();
    return updatedExemption || undefined;
  }

  async deleteMedicaidExemption(id: string): Promise<boolean> {
    const result = await db
      .delete(medicaidExemptions)
      .where(eq(medicaidExemptions.id, id));
    return (result.rowCount || 0) > 0;
  }

  async getMedicaidExemption(id: string): Promise<MedicaidExemption | undefined> {
    const [exemption] = await db
      .select()
      .from(medicaidExemptions)
      .where(eq(medicaidExemptions.id, id));
    return exemption || undefined;
  }

  async reorderMedicaidExemptions(items: { id: string; sortOrder: number }[]): Promise<void> {
    await db.transaction(async (tx) => {
      for (const item of items) {
        const result = await tx
          .update(medicaidExemptions)
          .set({
            sortOrder: item.sortOrder,
            updatedAt: new Date(),
          })
          .where(eq(medicaidExemptions.id, item.id));
        console.log(`✅ Update result for ${item.id}:`, result);
      }
    });
    console.log("✅ Medicaid exemption reordering completed successfully");
  }

  async ensureStateExemptionsExist(state: string): Promise<void> {
    const existing = await db
      .select()
      .from(medicaidExemptions)
      .where(eq(medicaidExemptions.state, state))
      .limit(1);
    
    if (existing.length > 0) {
      return;
    }
    
    const defaultExemptions = await db
      .select()
      .from(medicaidExemptions)
      .where(eq(medicaidExemptions.state, "DEFAULT"));
    
    if (defaultExemptions.length === 0) {
      console.error(`❌ No DEFAULT exemptions found to copy for state ${state}`);
      return;
    }
    
    const stateExemptions = defaultExemptions.map(ex => ({
      exemptionName: ex.exemptionName,
      abbreviation: ex.abbreviation,
      description: ex.description,
      state,
      minDurationMonths: ex.minDurationMonths,
      maxDurationMonths: ex.maxDurationMonths,
      defaultDurationMonths: ex.defaultDurationMonths,
      allowsPermanent: ex.allowsPermanent,
      isRenewable: ex.isRenewable,
      defaultAgeForExemption: ex.defaultAgeForExemption,
      isActive: ex.isActive,
      sortOrder: ex.sortOrder,
    }));
    
    await db.insert(medicaidExemptions).values(stateExemptions);
    console.log(`✅ Created Medicaid exemptions for state ${state} (${stateExemptions.length} exemptions)`);
  }

  async getExemptionsByState(state: string): Promise<MedicaidExemption[]> {
    const exemptions = await db
      .select()
      .from(medicaidExemptions)
      .where(eq(medicaidExemptions.state, state))
      .orderBy(medicaidExemptions.sortOrder);
    return exemptions;
  }

  async resetStateExemptionsToDefaults(state: string): Promise<void> {
    await db
      .delete(medicaidExemptions)
      .where(eq(medicaidExemptions.state, state));
    
    if (state !== 'DEFAULT') {
      await this.ensureStateExemptionsExist(state);
    }
    console.log(`✅ Reset Medicaid exemptions for state ${state} to DEFAULT values`);
  }

  async getUserExemptionHistory(userId: string): Promise<(UserExemptionHistory & { exemptionName?: string })[]> {
    const results = await db
      .select({
        userExemptionHistory,
        exemptionName: medicaidExemptions.exemptionName,
      })
      .from(userExemptionHistory)
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(eq(userExemptionHistory.userId, userId))
      .orderBy(sql`${userExemptionHistory.appliedDate} DESC`);
    
    return results.map(r => ({
      ...r.userExemptionHistory,
      exemptionName: r.exemptionName || undefined,
    }));
  }

  async getUserExemptionsByMedicaidExemptionId(medicaidExemptionId: string): Promise<UserExemptionHistory[]> {
    return await db
      .select()
      .from(userExemptionHistory)
      .where(eq(userExemptionHistory.medicaidExemptionId, medicaidExemptionId));
  }

  async createUserExemptionHistory(exemptionHistory: InsertUserExemptionHistory): Promise<UserExemptionHistory> {
    const [newHistory] = await db
      .insert(userExemptionHistory)
      .values(exemptionHistory)
      .returning();
    return newHistory;
  }

  async updateUserExemptionHistory(id: string, updates: Partial<InsertUserExemptionHistory>): Promise<UserExemptionHistory | undefined> {
    const [updatedHistory] = await db
      .update(userExemptionHistory)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(userExemptionHistory.id, id))
      .returning();
    return updatedHistory || undefined;
  }

  async deleteUserExemptionHistory(id: string): Promise<boolean> {
    const result = await db
      .delete(userExemptionHistory)
      .where(eq(userExemptionHistory.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getExemptionById(exemptionId: string): Promise<(UserExemptionHistory & { exemptionName?: string }) | undefined> {
    const [exemption] = await db
      .select({
        userExemptionHistory,
        exemptionName: medicaidExemptions.exemptionName,
      })
      .from(userExemptionHistory)
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(eq(userExemptionHistory.id, exemptionId));
    
    if (!exemption) return undefined;
    
    return {
      ...exemption.userExemptionHistory,
      exemptionName: exemption.exemptionName || undefined
    };
  }

  async getExemptionAttachments(exemptionId: string): Promise<any[]> {
    const result = await db
      .select({
        id: userExemptionAttachments.id,
        exemptionId: userExemptionAttachments.exemptionId,
        fileName: userExemptionAttachments.fileName,
        originalName: userExemptionAttachments.originalName,
        fileSize: userExemptionAttachments.fileSize,
        fileType: userExemptionAttachments.fileType,
        s3Key: userExemptionAttachments.s3Key,
        s3Bucket: userExemptionAttachments.s3Bucket,
        description: userExemptionAttachments.description,
        uploadedBy: userExemptionAttachments.uploadedBy,
        uploadedAt: userExemptionAttachments.uploadedAt,
        uploaderUsername: users.username,
      })
      .from(userExemptionAttachments)
      .leftJoin(users, eq(userExemptionAttachments.uploadedBy, users.id))
      .where(eq(userExemptionAttachments.exemptionId, exemptionId))
      .orderBy(sql`${userExemptionAttachments.uploadedAt} DESC`);

    return result;
  }

  async getExemptionAttachment(attachmentId: string): Promise<UserExemptionAttachment | undefined> {
    const [attachment] = await db
      .select()
      .from(userExemptionAttachments)
      .where(eq(userExemptionAttachments.id, attachmentId));
    return attachment;
  }

  async createExemptionAttachment(attachment: InsertUserExemptionAttachment): Promise<UserExemptionAttachment> {
    const [newAttachment] = await db
      .insert(userExemptionAttachments)
      .values(attachment)
      .returning();
    return newAttachment;
  }

  async updateExemptionAttachmentDescription(attachmentId: string, description: string): Promise<boolean> {
    const result = await db
      .update(userExemptionAttachments)
      .set({ description })
      .where(eq(userExemptionAttachments.id, attachmentId));
    return (result.rowCount ?? 0) > 0;
  }

  async deleteExemptionAttachment(attachmentId: string): Promise<boolean> {
    const result = await db
      .delete(userExemptionAttachments)
      .where(eq(userExemptionAttachments.id, attachmentId));
    return (result.rowCount ?? 0) > 0;
  }

  async getExemptionNotes(exemptionId: string): Promise<(ExemptionNote & { authorUsername?: string })[]> {
    return await db
      .select({
        id: exemptionNotes.id,
        createdAt: exemptionNotes.createdAt,
        updatedAt: exemptionNotes.updatedAt,
        exemptionId: exemptionNotes.exemptionId,
        authorUserId: exemptionNotes.authorUserId,
        authorType: exemptionNotes.authorType,
        noteText: exemptionNotes.noteText,
        isInternal: exemptionNotes.isInternal,
        readAt: exemptionNotes.readAt,
        readBy: exemptionNotes.readBy,
        authorUsername: users.username as string | null
      })
      .from(exemptionNotes)
      .leftJoin(users, eq(exemptionNotes.authorUserId, users.id))
      .where(eq(exemptionNotes.exemptionId, exemptionId))
      .orderBy(sql`${exemptionNotes.createdAt} ASC`);
  }

  async getExemptionNoteById(id: string): Promise<ExemptionNote | null> {
    const [note] = await db
      .select()
      .from(exemptionNotes)
      .where(eq(exemptionNotes.id, id))
      .limit(1);
    return note || null;
  }

  async createExemptionNote(note: InsertExemptionNote): Promise<ExemptionNote> {
    const [newNote] = await db
      .insert(exemptionNotes)
      .values(note)
      .returning();
    return newNote;
  }

  async updateExemptionNote(id: string, updates: Partial<InsertExemptionNote>): Promise<ExemptionNote | undefined> {
    const [updatedNote] = await db
      .update(exemptionNotes)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(exemptionNotes.id, id))
      .returning();
    return updatedNote || undefined;
  }

  async deleteExemptionNote(id: string): Promise<boolean> {
    const result = await db
      .delete(exemptionNotes)
      .where(eq(exemptionNotes.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async markExemptionNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    const result = await db
      .update(exemptionNotes)
      .set({ 
        readAt: new Date(),
        readBy: userId
      })
      .where(eq(exemptionNotes.id, noteId));
    return (result.rowCount ?? 0) > 0;
  }

  async getUnreadNotesCount(userId: string): Promise<{ exemptionNotes: number; reviewNotes: number }> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    
    if (!user) return { exemptionNotes: 0, reviewNotes: 0 };
    
    const isStaff = user.isAdmin || user.userRole === 'admin' || user.userRole === 'state_portal' || user.userRole === 'case_worker';
    
    if (isStaff) {
      const isStateStaff = user.userRole === 'state_portal' || user.userRole === 'case_worker';
      let staffState: string | null = null;
      if (isStateStaff) {
        const [cmRecord] = await db
          .select({ state: caseManagers.state })
          .from(caseManagers)
          .where(eq(caseManagers.userId, userId));
        staffState = cmRecord?.state || null;
      }
      
      if (isStateStaff && !staffState) {
        console.warn(`Staff user ${userId} with role ${user.userRole} lacks case manager state - returning 0 unread count for security`);
        return { exemptionNotes: 0, reviewNotes: 0 };
      }
      
      let accessibleExemptionsQuery = db
        .select({ exemptionId: userExemptionHistory.id })
        .from(userExemptionHistory)
        .leftJoin(users, eq(userExemptionHistory.userId, users.id))
        .leftJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId));
      
      if (isStateStaff && staffState) {
        accessibleExemptionsQuery = accessibleExemptionsQuery.where(
          sql`${enrollees.medicaidState} = ${staffState}`
        ) as any;
      }
      
      const exemptionIds = (await accessibleExemptionsQuery).map(e => e.exemptionId);
      
      let accessibleReviewsQuery = db
        .select({ reviewId: redeterminationReviews.id })
        .from(redeterminationReviews)
        .leftJoin(enrollees, eq(redeterminationReviews.userId, enrollees.userId));
      
      if (isStateStaff && staffState) {
        accessibleReviewsQuery = accessibleReviewsQuery.where(
          sql`${enrollees.medicaidState} = ${staffState}`
        ) as any;
      }
      
      const reviewIds = (await accessibleReviewsQuery).map(r => r.reviewId);
      
      const exemptionCount = exemptionIds.length > 0 ? await db
        .select({ count: sql<number>`count(*)::int` })
        .from(exemptionNotes)
        .where(
          and(
            eq(exemptionNotes.authorType, 'enrollee'),
            isNull(exemptionNotes.readAt),
            inArray(exemptionNotes.exemptionId, exemptionIds)
          )
        ) : [{ count: 0 }];
      
      const reviewCount = reviewIds.length > 0 ? await db
        .select({ count: sql<number>`count(*)::int` })
        .from(redeterminationReviewNotes)
        .where(
          and(
            eq(redeterminationReviewNotes.authorType, 'enrollee'),
            isNull(redeterminationReviewNotes.readAt),
            inArray(redeterminationReviewNotes.reviewId, reviewIds)
          )
        ) : [{ count: 0 }];
      
      return {
        exemptionNotes: exemptionCount[0]?.count || 0,
        reviewNotes: reviewCount[0]?.count || 0
      };
    } else {
      const userExemptions = await db
        .select({ exemptionId: userExemptionHistory.id })
        .from(userExemptionHistory)
        .where(eq(userExemptionHistory.userId, userId));
      
      const exemptionIds = userExemptions.map(e => e.exemptionId);
      
      const userReviews = await db
        .select({ reviewId: redeterminationReviews.id })
        .from(redeterminationReviews)
        .where(eq(redeterminationReviews.userId, userId));
      
      const reviewIds = userReviews.map(r => r.reviewId);
      
      const exemptionCount = exemptionIds.length > 0 ? await db
        .select({ count: sql<number>`count(*)::int` })
        .from(exemptionNotes)
        .where(
          and(
            eq(exemptionNotes.authorType, 'state_admin'),
            isNull(exemptionNotes.readAt),
            eq(exemptionNotes.isInternal, false),
            inArray(exemptionNotes.exemptionId, exemptionIds)
          )
        ) : [{ count: 0 }];
      
      const reviewCount = reviewIds.length > 0 ? await db
        .select({ count: sql<number>`count(*)::int` })
        .from(redeterminationReviewNotes)
        .where(
          and(
            eq(redeterminationReviewNotes.authorType, 'state_admin'),
            isNull(redeterminationReviewNotes.readAt),
            eq(redeterminationReviewNotes.isInternal, false),
            inArray(redeterminationReviewNotes.reviewId, reviewIds)
          )
        ) : [{ count: 0 }];
      
      return {
        exemptionNotes: exemptionCount[0]?.count || 0,
        reviewNotes: reviewCount[0]?.count || 0
      };
    }
  }

  async getAllUserExemptions(userId?: string): Promise<(UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; medicaidExemptionName?: string; allowsPermanent?: boolean })[]> {
    let query = db
      .select({
        id: userExemptionHistory.id,
        userId: userExemptionHistory.userId,
        medicaidExemptionId: userExemptionHistory.medicaidExemptionId,
        appliedDate: userExemptionHistory.appliedDate,
        applicationNotes: userExemptionHistory.applicationNotes,
        supportingDocuments: userExemptionHistory.supportingDocuments,
        requestDate: userExemptionHistory.requestDate,
        approvalDate: userExemptionHistory.approvalDate,
        approverUserId: userExemptionHistory.approverUserId,
        denialReason: userExemptionHistory.denialReason,
        status: userExemptionHistory.status,
        reviewedBy: userExemptionHistory.reviewedBy,
        reviewedDate: userExemptionHistory.reviewedDate,
        durationRequestedMonths: userExemptionHistory.durationRequestedMonths,
        durationApprovedMonths: userExemptionHistory.durationApprovedMonths,
        requestPermanent: userExemptionHistory.requestPermanent,
        isPermanent: userExemptionHistory.isPermanent,
        isRenewal: userExemptionHistory.isRenewal,
        effectiveDate: userExemptionHistory.effectiveDate,
        expirationDate: userExemptionHistory.expirationDate,
        createdAt: userExemptionHistory.createdAt,
        updatedAt: userExemptionHistory.updatedAt,
        createdBy: userExemptionHistory.createdBy,
        lastModifiedBy: userExemptionHistory.lastModifiedBy,
        username: users.username as string | null,
        firstName: users.firstName as string | null,
        lastName: users.lastName as string | null,
        medicaidExemptionName: medicaidExemptions.exemptionName as string | null,
        allowsPermanent: medicaidExemptions.allowsPermanent as boolean | null
      })
      .from(userExemptionHistory)
      .leftJoin(users, eq(userExemptionHistory.userId, users.id))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id));

    if (userId) {
      query = query.where(eq(userExemptionHistory.userId, userId)) as any;
    }

    return await query.orderBy(sql`${userExemptionHistory.requestDate} DESC`);
  }

  async getExemptionAnalytics(state: string, startDate: Date, endDate: Date, exemptionType?: string, status?: string): Promise<{
    summary: { total: number; active: number; expired: number; newThisMonth: number };
    monthlyTrend: { month: string; count: number }[];
    byType: { type: string; count: number; percentage: number }[];
    byStatus: { status: string; count: number }[];
  }> {
    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    // Base condition: enrollees in this state within the date range
    const conditions = [
      sql`${enrollees.medicaidState} = ${state}`,
      sql`${userExemptionHistory.requestDate} >= ${startDate}`,
      sql`${userExemptionHistory.requestDate} <= ${endDate}`
    ];

    if (exemptionType) {
      conditions.push(sql`${medicaidExemptions.exemptionName} = ${exemptionType}`);
    }

    if (status) {
      conditions.push(sql`${userExemptionHistory.status} = ${status}`);
    }

    const whereClause = sql.join(conditions, sql` AND `);

    // Get summary counts
    const summaryResult = await db
      .select({
        total: sql<number>`COUNT(*)::int`,
        active: sql<number>`COUNT(*) FILTER (WHERE ${userExemptionHistory.status} = 'approved' AND (${userExemptionHistory.expirationDate} IS NULL OR ${userExemptionHistory.expirationDate} > NOW()))::int`,
        expired: sql<number>`COUNT(*) FILTER (WHERE ${userExemptionHistory.status} = 'expired' OR (${userExemptionHistory.status} = 'approved' AND ${userExemptionHistory.expirationDate} <= NOW()))::int`,
        newThisMonth: sql<number>`COUNT(*) FILTER (WHERE ${userExemptionHistory.requestDate} >= ${firstOfMonth})::int`
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause);

    // Get monthly trend
    const monthlyResult = await db
      .select({
        month: sql<string>`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`,
        count: sql<number>`COUNT(*)::int`
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause)
      .groupBy(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`)
      .orderBy(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`);

    // Get monthly breakdown by status for stacked chart
    const monthlyByStatusResult = await db
      .select({
        month: sql<string>`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`,
        status: userExemptionHistory.status,
        count: sql<number>`COUNT(*)::int`
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause)
      .groupBy(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`, userExemptionHistory.status)
      .orderBy(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM')`);

    // Transform monthly by status into pivoted format
    const monthlyByStatusMap = new Map<string, { month: string; requested: number; under_review: number; waiting_on_enrollee: number; approved: number; denied: number; expired: number; withdrawn: number }>();
    for (const row of monthlyByStatusResult) {
      const month = row.month || '';
      if (!monthlyByStatusMap.has(month)) {
        monthlyByStatusMap.set(month, { month, requested: 0, under_review: 0, waiting_on_enrollee: 0, approved: 0, denied: 0, expired: 0, withdrawn: 0 });
      }
      const entry = monthlyByStatusMap.get(month)!;
      const statusKey = row.status as keyof typeof entry;
      if (statusKey && statusKey !== 'month' && statusKey in entry) {
        (entry as any)[statusKey] = row.count || 0;
      }
    }
    const monthlyByStatus = Array.from(monthlyByStatusMap.values());

    // Get by type breakdown
    const typeResult = await db
      .select({
        type: sql<string>`COALESCE(${medicaidExemptions.exemptionName}, 'Unknown')`,
        count: sql<number>`COUNT(*)::int`
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause)
      .groupBy(medicaidExemptions.exemptionName)
      .orderBy(sql`COUNT(*) DESC`);

    // Get by status breakdown
    const statusResult = await db
      .select({
        status: userExemptionHistory.status,
        count: sql<number>`COUNT(*)::int`
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause)
      .groupBy(userExemptionHistory.status);

    const summary = summaryResult[0] || { total: 0, active: 0, expired: 0, newThisMonth: 0 };
    const total = summary.total || 1; // Avoid division by zero

    return {
      summary: {
        total: summary.total || 0,
        active: summary.active || 0,
        expired: summary.expired || 0,
        newThisMonth: summary.newThisMonth || 0
      },
      monthlyTrend: monthlyResult.map(r => ({ month: r.month || '', count: r.count || 0 })),
      monthlyByStatus,
      byType: typeResult.map(r => ({
        type: r.type || 'Unknown',
        count: r.count || 0,
        percentage: Math.round(((r.count || 0) / total) * 100)
      })),
      byStatus: statusResult.map(r => ({ status: r.status || 'unknown', count: r.count || 0 }))
    };
  }

  async getExemptionDrilldown(state: string, month?: string, exemptionType?: string, status?: string, summaryType?: string): Promise<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    exemptionName: string | null;
    status: string;
    requestDate: Date;
    effectiveDate: Date | null;
    expirationDate: Date | null;
  }[]> {
    const conditions = [sql`${enrollees.medicaidState} = ${state}`];

    if (month) {
      conditions.push(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM') = ${month}`);
    }

    if (exemptionType) {
      conditions.push(sql`${medicaidExemptions.exemptionName} = ${exemptionType}`);
    }

    if (status) {
      console.log('[DRILLDOWN STORAGE] Adding status filter:', status);
      conditions.push(sql`${userExemptionHistory.status} = ${status}`);
    }

    if (summaryType) {
      console.log('[DRILLDOWN STORAGE] Adding summaryType filter:', summaryType);
      const now = new Date();
      const currentMonth = now.toISOString().slice(0, 7);
      
      switch (summaryType) {
        case 'active':
          conditions.push(sql`${userExemptionHistory.status} = 'approved'`);
          conditions.push(sql`(${userExemptionHistory.expirationDate} IS NULL OR ${userExemptionHistory.expirationDate} >= NOW())`);
          break;
        case 'expired':
          conditions.push(sql`${userExemptionHistory.expirationDate} < NOW()`);
          break;
        case 'newThisMonth':
          conditions.push(sql`TO_CHAR(${userExemptionHistory.requestDate}, 'YYYY-MM') = ${currentMonth}`);
          break;
      }
    }

    console.log('[DRILLDOWN STORAGE] Total conditions:', conditions.length);
    const whereClause = sql.join(conditions, sql` AND `);

    const results = await db
      .select({
        id: userExemptionHistory.id,
        firstName: users.firstName,
        lastName: users.lastName,
        exemptionName: medicaidExemptions.exemptionName,
        status: userExemptionHistory.status,
        requestDate: userExemptionHistory.requestDate,
        effectiveDate: userExemptionHistory.effectiveDate,
        expirationDate: userExemptionHistory.expirationDate
      })
      .from(userExemptionHistory)
      .innerJoin(users, eq(userExemptionHistory.userId, users.id))
      .innerJoin(enrollees, eq(userExemptionHistory.userId, enrollees.userId))
      .leftJoin(medicaidExemptions, eq(userExemptionHistory.medicaidExemptionId, medicaidExemptions.id))
      .where(whereClause)
      .orderBy(sql`${userExemptionHistory.requestDate} DESC`)
      .limit(100);

    return results.map(r => ({
      id: r.id,
      firstName: r.firstName,
      lastName: r.lastName,
      exemptionName: r.exemptionName,
      status: r.status,
      requestDate: r.requestDate,
      effectiveDate: r.effectiveDate,
      expirationDate: r.expirationDate
    }));
  }
}

export const exemptionStorage = new ExemptionStorage();
