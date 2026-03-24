import { 
  redeterminationConfig, 
  redeterminationStates, 
  redeterminationReviews, 
  redeterminationReviewHistory,
  redeterminationReviewNotes,
  users 
} from "@shared/schema";
import { db } from "../db";
import { eq, desc, and, sql } from "drizzle-orm";
import type { IRedeterminationStorage } from "./interfaces";

export class RedeterminationStorage implements IRedeterminationStorage {
  async ensureDefaultRedeterminationConfigExists(): Promise<void> {
    // No-op: DEFAULT config is now seeded via SQL/prod/seed_redetermination_config.sql
    // This method is kept for backwards compatibility but does nothing
    // The SQL seed script runs during ensureMonthlyComplianceViewExists()
  }

  async ensureStateRedeterminationConfigExists(state: string): Promise<void> {
    const existing = await db
      .select()
      .from(redeterminationConfig)
      .where(eq(redeterminationConfig.state, state))
      .limit(1);
    
    if (existing.length > 0) {
      return;
    }
    
    const defaultConfig = await db
      .select()
      .from(redeterminationConfig)
      .where(eq(redeterminationConfig.state, "DEFAULT"))
      .limit(1);
    
    if (defaultConfig.length === 0) {
      console.error(`❌ No DEFAULT redetermination config found to copy for state ${state}`);
      return;
    }
    
    await db.insert(redeterminationConfig).values({
      state,
      reviewFrequencyMonths: defaultConfig[0].reviewFrequencyMonths,
      minCompliantMonthsToApprove: defaultConfig[0].minCompliantMonthsToApprove,
      minCompliantMonthsToFlag: defaultConfig[0].minCompliantMonthsToFlag,
      verificationMonthsRequired: defaultConfig[0].verificationMonthsRequired,
    });
    console.log(`✅ Created redetermination config for state ${state} from DEFAULT`);
  }

  async getRedeterminationConfigByState(state: string): Promise<any | null> {
    const stateConfig = await db
      .select()
      .from(redeterminationConfig)
      .where(eq(redeterminationConfig.state, state))
      .limit(1);
    
    if (stateConfig.length > 0) {
      return stateConfig[0];
    }
    
    const defaultConfig = await db
      .select()
      .from(redeterminationConfig)
      .where(eq(redeterminationConfig.state, "DEFAULT"))
      .limit(1);
    
    return defaultConfig.length > 0 ? defaultConfig[0] : null;
  }

  async updateRedeterminationConfig(state: string, updates: { reviewFrequencyMonths?: number; minCompliantMonthsToApprove?: number; minCompliantMonthsToFlag?: number; verificationMonthsRequired?: number }): Promise<any> {
    const updateData: any = {};
    if (updates.reviewFrequencyMonths !== undefined) updateData.reviewFrequencyMonths = updates.reviewFrequencyMonths;
    if (updates.minCompliantMonthsToApprove !== undefined) updateData.minCompliantMonthsToApprove = updates.minCompliantMonthsToApprove;
    if (updates.minCompliantMonthsToFlag !== undefined) updateData.minCompliantMonthsToFlag = updates.minCompliantMonthsToFlag;
    if (updates.verificationMonthsRequired !== undefined) updateData.verificationMonthsRequired = updates.verificationMonthsRequired;
    
    updateData.updatedAt = new Date();
    
    const result = await db
      .update(redeterminationConfig)
      .set(updateData)
      .where(eq(redeterminationConfig.state, state))
      .returning();
    
    return result[0];
  }

  async resetStateRedeterminationConfigToDefaults(state: string): Promise<void> {
    await db
      .delete(redeterminationConfig)
      .where(eq(redeterminationConfig.state, state));
    
    if (state === 'DEFAULT') {
      await this.ensureDefaultRedeterminationConfigExists();
    } else {
      await this.ensureStateRedeterminationConfigExists(state);
    }
    console.log(`✅ Reset redetermination config for state ${state} to DEFAULT values`);
  }

  async ensureRedeterminationTriggerExists(): Promise<void> {
    await db.execute(sql`
      -- Drop existing trigger and function if they exist
      DROP TRIGGER IF EXISTS set_next_redetermination_due_trigger ON users;
      DROP FUNCTION IF EXISTS set_next_redetermination_due();
      
      -- Create function to auto-calculate next_redetermination_due
      CREATE OR REPLACE FUNCTION set_next_redetermination_due()
      RETURNS TRIGGER AS $$
      BEGIN
        -- Only set if not explicitly provided (allows manual override during INSERT)
        IF NEW.next_redetermination_due IS NULL THEN
          NEW.next_redetermination_due := NEW.created_at + INTERVAL '6 months';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      
      -- Create trigger that fires BEFORE INSERT
      CREATE TRIGGER set_next_redetermination_due_trigger
        BEFORE INSERT ON users
        FOR EACH ROW
        EXECUTE FUNCTION set_next_redetermination_due();
      
      -- Backfill existing users who don't have next_redetermination_due set
      UPDATE users
      SET next_redetermination_due = created_at + INTERVAL '6 months'
      WHERE next_redetermination_due IS NULL;
    `);
    console.log('✅ Redetermination trigger created and existing users backfilled');
  }

  async ensureStateRedeterminationStatesExist(medicaidState: string): Promise<void> {
    if (medicaidState === 'DEFAULT') return;
    
    const existing = await db.execute<any>(sql`
      SELECT COUNT(*) as count
      FROM redetermination_states
      WHERE medicaid_state = ${medicaidState}
    `);
    
    if (existing.rows[0].count > 0) {
      return;
    }
    
    const result = await db.execute(sql`
      INSERT INTO redetermination_states (
        medicaid_state, code, label, description,
        final_flag, comment_required, system_controlled,
        sla_days, alert_days_before, color, icon, sort_order, active
      )
      SELECT
        ${medicaidState}, code, label, description,
        final_flag, comment_required, system_controlled,
        sla_days, alert_days_before, color, icon, sort_order, active
      FROM redetermination_states
      WHERE medicaid_state = 'DEFAULT'
        AND active = true
    `);
    
    console.log(`✅ Auto-copied DEFAULT redetermination states to ${medicaidState}`);
  }

  async getRedeterminationStates(medicaidState?: string): Promise<any[]> {
    const state = medicaidState || 'DEFAULT';
    
    if (state !== 'DEFAULT') {
      await this.ensureStateRedeterminationStatesExist(state);
    }
    
    const result = await db.execute<any>(sql`
      SELECT
        id,
        medicaid_state AS "medicaidState",
        code,
        label,
        description,
        final_flag AS "finalFlag",
        comment_required AS "commentRequired",
        system_controlled AS "systemControlled",
        sla_days AS "slaDays",
        alert_days_before AS "alertDaysBefore",
        color,
        icon,
        sort_order AS "sortOrder",
        active,
        CASE WHEN medicaid_state != 'DEFAULT' THEN true ELSE false END AS "isCustomized"
      FROM redetermination_states
      WHERE medicaid_state = ${state}
      ORDER BY sort_order ASC
    `);
    
    return result.rows;
  }

  async getRedeterminationStateByCode(code: string, medicaidState?: string): Promise<any | null> {
    const state = medicaidState || 'DEFAULT';
    
    if (state !== 'DEFAULT') {
      await this.ensureStateRedeterminationStatesExist(state);
    }
    
    const result = await db.execute<any>(sql`
      SELECT
        id,
        medicaid_state AS "medicaidState",
        code,
        label,
        description,
        final_flag AS "finalFlag",
        comment_required AS "commentRequired",
        system_controlled AS "systemControlled",
        sla_days AS "slaDays",
        alert_days_before AS "alertDaysBefore",
        color,
        icon,
        sort_order AS "sortOrder",
        active,
        CASE WHEN medicaid_state != 'DEFAULT' THEN true ELSE false END AS "isCustomized"
      FROM redetermination_states
      WHERE medicaid_state = ${state}
        AND code = ${code}
        AND active = true
      LIMIT 1
    `);
    
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  async getRedeterminationStateById(id: string): Promise<any | null> {
    const result = await db.execute<any>(sql`
      SELECT
        id,
        medicaid_state AS "medicaidState",
        code,
        label,
        description,
        final_flag AS "finalFlag",
        comment_required AS "commentRequired",
        system_controlled AS "systemControlled",
        sla_days AS "slaDays",
        alert_days_before AS "alertDaysBefore",
        color,
        icon,
        sort_order AS "sortOrder",
        active,
        CASE WHEN medicaid_state != 'DEFAULT' THEN true ELSE false END AS "isCustomized"
      FROM redetermination_states
      WHERE id = ${id}
      LIMIT 1
    `);
    
    return result.rows.length > 0 ? result.rows[0] : null;
  }

  async updateRedeterminationState(id: string, updates: { code?: string; label?: string; description?: string; slaDays?: number; alertDaysBefore?: number; color?: string; icon?: string; active?: boolean; commentRequired?: boolean; finalFlag?: boolean }): Promise<any> {
    const state = await db.execute<any>(sql`
      SELECT system_controlled, code
      FROM redetermination_states
      WHERE id = ${id}
      LIMIT 1
    `);
    
    if (state.rows.length === 0) {
      throw new Error('Redetermination state not found');
    }
    
    if (state.rows[0].system_controlled) {
      throw new Error('Cannot modify system-controlled states (Auto-Approved, Flagged for Review)');
    }
    
    const sqlFragments = [];
    
    if (updates.code !== undefined) {
      sqlFragments.push(sql`code = ${updates.code}`);
    }
    if (updates.label !== undefined) {
      sqlFragments.push(sql`label = ${updates.label}`);
    }
    if (updates.description !== undefined) {
      sqlFragments.push(sql`description = ${updates.description}`);
    }
    if (updates.slaDays !== undefined) {
      sqlFragments.push(sql`sla_days = ${updates.slaDays}`);
    }
    if (updates.alertDaysBefore !== undefined) {
      sqlFragments.push(sql`alert_days_before = ${updates.alertDaysBefore}`);
    }
    if (updates.color !== undefined) {
      sqlFragments.push(sql`color = ${updates.color}`);
    }
    if (updates.icon !== undefined) {
      sqlFragments.push(sql`icon = ${updates.icon}`);
    }
    if (updates.active !== undefined) {
      sqlFragments.push(sql`active = ${updates.active}`);
    }
    if (updates.commentRequired !== undefined) {
      sqlFragments.push(sql`comment_required = ${updates.commentRequired}`);
    }
    if (updates.finalFlag !== undefined) {
      sqlFragments.push(sql`final_flag = ${updates.finalFlag}`);
    }
    
    if (sqlFragments.length === 0) {
      throw new Error('No valid updates provided');
    }
    
    sqlFragments.push(sql`updated_at = CURRENT_TIMESTAMP`);
    
    const setClause = sql.join(sqlFragments, sql`, `);
    
    const result = await db.execute<any>(sql`
      UPDATE redetermination_states
      SET ${setClause}
      WHERE id = ${id}
      RETURNING *
    `);
    
    console.log(`📋 Updated redetermination state ${state.rows[0].code}:`, updates);
    return result.rows[0];
  }

  async createRedeterminationState(stateData: { medicaidState: string; code: string; label: string; description?: string; finalFlag?: boolean; commentRequired?: boolean; slaDays?: number; alertDaysBefore?: number; color: string; icon: string; sortOrder: number }): Promise<any> {
    const existing = await db.execute<any>(sql`
      SELECT id FROM redetermination_states
      WHERE medicaid_state = ${stateData.medicaidState}
        AND code = ${stateData.code}
      LIMIT 1
    `);
    
    if (existing.rows.length > 0) {
      throw new Error(`State with code '${stateData.code}' already exists for ${stateData.medicaidState}`);
    }
    
    const result = await db.execute<any>(sql`
      INSERT INTO redetermination_states (
        medicaid_state, code, label, description,
        final_flag, comment_required, system_controlled,
        sla_days, alert_days_before, color, icon, sort_order, active
      ) VALUES (
        ${stateData.medicaidState},
        ${stateData.code},
        ${stateData.label},
        ${stateData.description || ''},
        ${stateData.finalFlag || false},
        ${stateData.commentRequired || false},
        false,
        ${stateData.slaDays || null},
        ${stateData.alertDaysBefore || null},
        ${stateData.color},
        ${stateData.icon},
        ${stateData.sortOrder},
        true
      )
      RETURNING *
    `);
    
    console.log(`📋 Created new redetermination state ${stateData.code} for ${stateData.medicaidState}`);
    return result.rows[0];
  }

  async deleteRedeterminationState(id: string): Promise<void> {
    const state = await db.execute<any>(sql`
      SELECT system_controlled, code, medicaid_state
      FROM redetermination_states
      WHERE id = ${id}
      LIMIT 1
    `);
    
    if (state.rows.length === 0) {
      throw new Error('Redetermination state not found');
    }
    
    if (state.rows[0].system_controlled) {
      throw new Error('Cannot delete system-controlled states');
    }
    
    if (state.rows[0].medicaid_state === 'DEFAULT') {
      throw new Error('Cannot delete DEFAULT states');
    }
    
    await db.execute(sql`
      DELETE FROM redetermination_states
      WHERE id = ${id}
    `);
    
    console.log(`📋 Deleted redetermination state ${state.rows[0].code}`);
  }

  async resetStateRedeterminationStatesToDefaults(medicaidState: string): Promise<void> {
    if (medicaidState === 'DEFAULT') {
      throw new Error('Cannot reset DEFAULT states');
    }
    
    const currentStates = await db.execute<any>(sql`
      SELECT id, code FROM redetermination_states
      WHERE medicaid_state = ${medicaidState}
    `);
    
    const defaultStates = await db.execute<any>(sql`
      SELECT id, code FROM redetermination_states
      WHERE medicaid_state = 'DEFAULT'
    `);
    
    const defaultStatesByCode = new Map<string, string>();
    for (const ds of defaultStates.rows) {
      defaultStatesByCode.set(ds.code, ds.id);
    }
    
    for (const currentState of currentStates.rows) {
      const defaultStateId = defaultStatesByCode.get(currentState.code);
      if (defaultStateId) {
        const updateResult = await db.execute(sql`
          UPDATE redetermination_reviews
          SET state_id = ${defaultStateId}
          WHERE state_id = ${currentState.id}
        `);
        if (updateResult.rowCount && updateResult.rowCount > 0) {
          console.log(`📋 Remapped ${updateResult.rowCount} reviews from state ${currentState.code} to DEFAULT`);
        }
      }
    }
    
    const deleteResult = await db.execute<any>(sql`
      DELETE FROM redetermination_states
      WHERE medicaid_state = ${medicaidState}
    `);
    
    console.log(`📋 Deleted ${deleteResult.rowCount || 0} state-specific redetermination states for ${medicaidState}`);
    
    await this.ensureStateRedeterminationStatesExist(medicaidState);
    
    const newStates = await db.execute<any>(sql`
      SELECT id, code FROM redetermination_states
      WHERE medicaid_state = ${medicaidState}
    `);
    
    const newStatesByCode = new Map<string, string>();
    for (const ns of newStates.rows) {
      newStatesByCode.set(ns.code, ns.id);
    }
    
    for (const [code, defaultStateId] of defaultStatesByCode) {
      const newStateId = newStatesByCode.get(code);
      if (newStateId) {
        const remapResult = await db.execute(sql`
          UPDATE redetermination_reviews rr
          SET state_id = ${newStateId}
          FROM users u
          WHERE rr.user_id = u.id
            AND rr.state_id = ${defaultStateId}
            AND u.medicaid_state = ${medicaidState}
        `);
        if (remapResult.rowCount && remapResult.rowCount > 0) {
          console.log(`📋 Remapped ${remapResult.rowCount} reviews back to new ${code} state for ${medicaidState}`);
        }
      }
    }
    
    console.log(`📋 Reset redetermination states to defaults for ${medicaidState}`);
  }

  async createRedeterminationReview(reviewData: { userId: string; reviewPeriodStart: Date; reviewPeriodEnd: Date; nextReviewDue: Date; complianceSummary: any; compliancePercentage?: number; compliantMonths?: number; eligibleMonths?: number; stateId: string }): Promise<any> {
    const result = await db.insert(redeterminationReviews).values({
      userId: reviewData.userId,
      reviewPeriodStart: reviewData.reviewPeriodStart,
      reviewPeriodEnd: reviewData.reviewPeriodEnd,
      reviewDate: new Date(),
      nextReviewDue: reviewData.nextReviewDue,
      complianceSummary: reviewData.complianceSummary,
      compliancePercentage: reviewData.compliancePercentage ?? null,
      compliantMonths: reviewData.compliantMonths ?? null,
      eligibleMonths: reviewData.eligibleMonths ?? null,
      stateId: reviewData.stateId,
      completedAt: new Date(),
    }).returning();
    
    return result[0];
  }

  async createRedeterminationReviewsBatch(options: { state?: string; runDate?: Date }): Promise<{ reviewsCreated: number; autoApprovedCount: number; flaggedCount: number; executionTimeMs: number }> {
    const runDate = options.runDate || new Date();
    const state = options.state || null;
    
    const result = await db.execute(sql`
      SELECT * FROM batch_create_redetermination_reviews(${state}, ${runDate})
    `);
    
    const row = result.rows[0];
    
    return {
      reviewsCreated: row?.reviews_created || 0,
      autoApprovedCount: row?.auto_approved_count || 0,
      flaggedCount: row?.flagged_count || 0,
      executionTimeMs: row?.execution_time_ms || 0
    };
  }

  async getRedeterminationReviewsByUser(userId: string): Promise<any[]> {
    const reviews = await db
      .select({
        id: redeterminationReviews.id,
        userId: redeterminationReviews.userId,
        reviewPeriodStart: redeterminationReviews.reviewPeriodStart,
        reviewPeriodEnd: redeterminationReviews.reviewPeriodEnd,
        reviewDate: redeterminationReviews.reviewDate,
        nextReviewDue: redeterminationReviews.nextReviewDue,
        reviewedBy: redeterminationReviews.reviewedBy,
        complianceSummary: redeterminationReviews.complianceSummary,
        compliancePercentage: redeterminationReviews.compliancePercentage,
        compliantMonths: redeterminationReviews.compliantMonths,
        eligibleMonths: redeterminationReviews.eligibleMonths,
        stateId: redeterminationReviews.stateId,
        createdAt: redeterminationReviews.createdAt,
        updatedAt: redeterminationReviews.updatedAt,
        completedAt: redeterminationReviews.completedAt,
        state_label: redeterminationStates.label,
        state_code: redeterminationStates.code,
        state_color: redeterminationStates.color,
        state_icon: redeterminationStates.icon,
        state_is_final: redeterminationStates.finalFlag,
      })
      .from(redeterminationReviews)
      .leftJoin(redeterminationStates, eq(redeterminationReviews.stateId, redeterminationStates.id))
      .where(eq(redeterminationReviews.userId, userId))
      .orderBy(desc(redeterminationReviews.reviewPeriodEnd));
    
    return reviews.map(r => ({
      ...r,
      currentStateCode: r.state_code,
      isFinal: r.state_is_final,
    }));
  }

  async getLatestRedeterminationReview(userId: string): Promise<any | null> {
    const reviews = await db
      .select()
      .from(redeterminationReviews)
      .where(eq(redeterminationReviews.userId, userId))
      .orderBy(desc(redeterminationReviews.reviewPeriodEnd))
      .limit(1);
    
    return reviews.length > 0 ? reviews[0] : null;
  }

  async getRedeterminationReviewById(reviewId: string): Promise<any | null> {
    console.log(`🔍 storage.getRedeterminationReviewById called for reviewId: ${reviewId}`);
    
    try {
      const reviews = await db
        .select()
        .from(redeterminationReviews)
        .where(eq(redeterminationReviews.id, reviewId))
        .limit(1);
      
      if (reviews.length === 0) {
        console.log(`❌ No review found with ID: ${reviewId}`);
        return null;
      }
      
      const review = reviews[0];
      console.log(`✅ Found review for user_id: ${review.user_id}, compliance_summary exists: ${!!review.compliance_summary}`);
      
      let complianceSummary = { monthlyResults: [] };
      if (review.compliance_summary && typeof review.compliance_summary === 'object') {
        const summary = review.compliance_summary as any;
        if (summary.monthlyData && Array.isArray(summary.monthlyData)) {
          complianceSummary.monthlyResults = summary.monthlyData.map((md: any) => ({
            month: `${md.year}-${String(md.month).padStart(2, '0')}`,
            status: md.status,
            hours: md.hours,
            requiredHours: md.requiredHours,
            activities: md.activities
          }));
        }
      }
      
      console.log(`📊 Transformed ${complianceSummary.monthlyResults.length} monthly results`);
      
      const reviewHistory = await this.getRedeterminationReviewHistory(reviewId);
      console.log(`📜 Fetched ${reviewHistory.length} history records`);
      
      return {
        ...review,
        complianceSummary,
        reviewHistory
      };
    } catch (error) {
      console.error(`❌ Error in getRedeterminationReviewById:`, error);
      throw error;
    }
  }

  async updateRedeterminationReview(reviewId: string, updates: any): Promise<any> {
    const result = await db
      .update(redeterminationReviews)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(redeterminationReviews.id, reviewId))
      .returning();
    
    return result[0];
  }

  async createRedeterminationReviewHistory(historyData: { reviewId: string; changedBy: string; changedByName?: string; previousStateId?: string | null; newStateId: string; changeNotes?: string }): Promise<any> {
    const result = await db
      .insert(redeterminationReviewHistory)
      .values({
        reviewId: historyData.reviewId,
        changedBy: historyData.changedBy,
        changedByName: historyData.changedByName || null,
        previousStateId: historyData.previousStateId || null,
        newStateId: historyData.newStateId,
        changeNotes: historyData.changeNotes || null,
      })
      .returning();
    
    return result[0];
  }

  async getRedeterminationReviewHistory(reviewId: string): Promise<any[]> {
    const history = await db
      .select({
        id: redeterminationReviewHistory.id,
        reviewId: redeterminationReviewHistory.reviewId,
        changedBy: redeterminationReviewHistory.changedBy,
        changedByName: redeterminationReviewHistory.changedByName,
        changedAt: redeterminationReviewHistory.changedAt,
        previousStateId: redeterminationReviewHistory.previousStateId,
        newStateId: redeterminationReviewHistory.newStateId,
        changeNotes: redeterminationReviewHistory.changeNotes,
        changedByFirstName: users.firstName,
        changedByLastName: users.lastName,
      })
      .from(redeterminationReviewHistory)
      .leftJoin(users, eq(redeterminationReviewHistory.changedBy, users.id))
      .where(eq(redeterminationReviewHistory.reviewId, reviewId))
      .orderBy(desc(redeterminationReviewHistory.changedAt));
    
    return history;
  }

  async createRedeterminationReviewNote(noteData: { reviewId: string; authorUserId: string; authorType: string; noteText: string; isInternal: boolean }): Promise<any> {
    const result = await db
      .insert(redeterminationReviewNotes)
      .values({
        reviewId: noteData.reviewId,
        authorUserId: noteData.authorUserId,
        authorType: noteData.authorType,
        noteText: noteData.noteText,
        isInternal: noteData.isInternal,
      })
      .returning();
    
    return result[0];
  }

  async getRedeterminationReviewNotes(reviewId: string): Promise<any[]> {
    const notes = await db
      .select({
        id: redeterminationReviewNotes.id,
        reviewId: redeterminationReviewNotes.reviewId,
        authorUserId: redeterminationReviewNotes.authorUserId,
        authorType: redeterminationReviewNotes.authorType,
        noteText: redeterminationReviewNotes.noteText,
        isInternal: redeterminationReviewNotes.isInternal,
        createdAt: redeterminationReviewNotes.createdAt,
        readAt: redeterminationReviewNotes.readAt,
        readBy: redeterminationReviewNotes.readBy,
        authorFirstName: users.firstName,
        authorLastName: users.lastName,
        authorUsername: users.username,
      })
      .from(redeterminationReviewNotes)
      .leftJoin(users, eq(redeterminationReviewNotes.authorUserId, users.id))
      .where(eq(redeterminationReviewNotes.reviewId, reviewId))
      .orderBy(desc(redeterminationReviewNotes.createdAt));
    
    return notes;
  }

  async deleteRedeterminationReviewNote(noteId: string): Promise<void> {
    await db
      .delete(redeterminationReviewNotes)
      .where(eq(redeterminationReviewNotes.id, noteId));
  }

  async markRedeterminationReviewNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    const result = await db
      .update(redeterminationReviewNotes)
      .set({ 
        readAt: new Date(),
        readBy: userId
      })
      .where(eq(redeterminationReviewNotes.id, noteId));
    return result.rowCount > 0;
  }

  async getRedeterminationReviewsList(filters: { search?: string; status?: string; outcome?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number; offset?: number }): Promise<{ reviews: any[]; total: number; totalPages: number }> {
    const page = filters.page || 1;
    const limit = filters.limit || 50;
    const offset = filters.offset || 0;
    
    const query = sql`
      WITH latest_reviews AS (
        SELECT DISTINCT ON (rr.user_id)
          rr.id,
          rr.user_id,
          rr.review_period_start,
          rr.review_period_end,
          rr.review_date,
          rr.next_review_due,
          rr.reviewed_by,
          rr.compliance_summary,
          rr.state_id,
          rr.created_at,
          rr.updated_at,
          rr.last_modified_by,
          rr.compliant_months,
          rr.eligible_months,
          rr.compliance_percentage
        FROM redetermination_reviews rr
        JOIN users u ON rr.user_id = u.id
        JOIN enrollees e ON rr.user_id = e.user_id
        WHERE 1=1
          ${filters.medicaidState ? sql`AND e.medicaid_state = ${filters.medicaidState}` : sql``}
        ORDER BY rr.user_id, rr.review_period_end DESC
      ),
      historical_compliance AS (
        -- Use LIVE data from monthly_compliance_history VIEW instead of stored snapshot
        SELECT 
          lr.id AS review_id,
          lr.user_id,
          lr.review_period_start,
          lr.review_period_end,
          json_agg(
            json_build_object(
              'year', mch.year,
              'month', mch.month,
              'status', mch.compliance_status::text,
              'complianceStatus', mch.compliance_status::text,
              'exemptionName', mch.exemption_name,
              'totalHours', COALESCE(mch.total_hours, 0),
              'reportedHours', COALESCE(mch.total_hours, 0),
              'requiredHours', COALESCE(mch.required_hours, 80),
              'exemptionEffectiveDate', mch.exemption_effective_date,
              'exemptionExpirationDate', mch.exemption_expiration_date,
              'color', CASE
                WHEN mch.compliance_status::text = 'Compliant' AND COALESCE(mch.alert_count, 0) > 0 THEN 'yellow'
                WHEN mch.compliance_status::text = 'Compliant' THEN 'green'
                WHEN mch.compliance_status::text = 'Non-Compliant' THEN 'red'
                WHEN mch.compliance_status::text IN ('Exempt', 'Not Required') THEN 'blue'
                ELSE 'gray'
              END,
              'tooltip', CASE
                WHEN mch.compliance_status::text = 'Compliant' AND COALESCE(mch.alert_count, 0) > 0 
                  THEN TO_CHAR(make_date(mch.year, mch.month, 1), 'Mon YYYY') || ': Compliant - Has alerts'
                WHEN mch.compliance_status::text = 'Compliant' 
                  THEN TO_CHAR(make_date(mch.year, mch.month, 1), 'Mon YYYY') || ': Compliant'
                WHEN mch.compliance_status::text = 'Non-Compliant' 
                  THEN TO_CHAR(make_date(mch.year, mch.month, 1), 'Mon YYYY') || ': Non-Compliant'
                WHEN mch.compliance_status::text IN ('Exempt', 'Not Required') 
                  THEN TO_CHAR(make_date(mch.year, mch.month, 1), 'Mon YYYY') || ': ' || mch.compliance_status::text
                ELSE TO_CHAR(make_date(mch.year, mch.month, 1), 'Mon YYYY') || ': Unknown'
              END
            )
            ORDER BY mch.year ASC, mch.month ASC
          ) AS monthly_compliance,
          -- Calculate LIVE compliance stats from VIEW data
          COUNT(*) FILTER (WHERE mch.compliance_status::text IN ('Compliant', 'Exempt', 'Not Required'))::int AS live_compliant_months,
          COUNT(*)::int AS live_eligible_months,
          CASE 
            WHEN COUNT(*) > 0 
            THEN ROUND(100.0 * COUNT(*) FILTER (WHERE mch.compliance_status::text IN ('Compliant', 'Exempt', 'Not Required')) / COUNT(*), 0)::int
            ELSE 0
          END AS live_compliance_percentage
        FROM latest_reviews lr
        JOIN monthly_compliance_history mch ON mch.user_id = lr.user_id
          AND make_date(mch.year, mch.month, 1) >= lr.review_period_start
          AND make_date(mch.year, mch.month, 1) <= lr.review_period_end
        GROUP BY lr.id, lr.user_id, lr.review_period_start, lr.review_period_end
      )
      SELECT 
        lr.id,
        lr.user_id,
        u.first_name,
        u.last_name,
        e.medicaid_id,
        u.email,
        u.username,
        lr.review_period_start,
        lr.review_period_end,
        lr.review_date,
        lr.next_review_due,
        lr.updated_at,
        modifier.username AS last_modified_by_username,
        lr.state_id,
        rs.code AS state_code,
        rs.label AS state_label,
        rs.description AS state_description,
        rs.color AS state_color,
        rs.icon AS state_icon,
        rs.final_flag AS state_is_final,
        lr.compliance_summary,
        COALESCE(hc.monthly_compliance, '[]'::json) AS monthly_compliance,
        COALESCE(hc.live_compliant_months, lr.compliant_months) AS compliant_months,
        COALESCE(hc.live_eligible_months, lr.eligible_months) AS eligible_months,
        COALESCE(hc.live_compliance_percentage, lr.compliance_percentage) AS compliance_percentage,
        reviewer.first_name AS reviewed_by_first_name,
        reviewer.last_name AS reviewed_by_last_name,
        COALESCE(rc.review_frequency_months, 6) AS review_frequency_months,
        COUNT(*) OVER() AS total_count
      FROM latest_reviews lr
      JOIN users u ON lr.user_id = u.id
      JOIN enrollees e ON lr.user_id = e.user_id
      LEFT JOIN historical_compliance hc ON lr.id = hc.review_id
      LEFT JOIN users reviewer ON lr.reviewed_by = reviewer.id
      LEFT JOIN users modifier ON lr.last_modified_by = modifier.id
      LEFT JOIN redetermination_config rc ON rc.state = e.medicaid_state
      LEFT JOIN redetermination_states rs ON lr.state_id = rs.id
      WHERE 1=1
        ${filters.search ? sql`AND (LOWER(u.first_name || ' ' || u.last_name) LIKE LOWER(${'%' + filters.search + '%'}) 
          OR LOWER(e.medicaid_id) LIKE LOWER(${'%' + filters.search + '%'})
          OR LOWER(u.email) LIKE LOWER(${'%' + filters.search + '%'}))` : sql``}
        ${filters.status ? sql`AND lr.state_id = ${filters.status}` : sql``}
        ${filters.isFinal === 'true' ? sql`AND rs.final_flag = true` : filters.isFinal === 'false' ? sql`AND rs.final_flag = false` : sql``}
        ${filters.dateFrom ? sql`AND lr.review_period_end >= ${filters.dateFrom}::date` : sql``}
        ${filters.dateTo ? sql`AND lr.review_period_end <= ${filters.dateTo}::date` : sql``}
      ORDER BY 
        ${filters.sortBy === 'name' ? (filters.sortDirection === 'desc' ? sql`u.username DESC NULLS LAST` : sql`u.username ASC NULLS LAST`) :
          filters.sortBy === 'email' ? (filters.sortDirection === 'desc' ? sql`u.email DESC` : sql`u.email ASC`) : 
          filters.sortBy === 'username' ? (filters.sortDirection === 'desc' ? sql`u.username DESC` : sql`u.username ASC`) :
          filters.sortBy === 'medicaidId' ? (filters.sortDirection === 'desc' ? sql`e.medicaid_id DESC` : sql`e.medicaid_id ASC`) :
          filters.sortBy === 'reviewDate' ? (filters.sortDirection === 'desc' ? sql`lr.review_date DESC NULLS LAST` : sql`lr.review_date ASC NULLS LAST`) :
          filters.sortBy === 'compliance' ? (filters.sortDirection === 'desc' ? sql`lr.compliance_percentage DESC NULLS LAST` : sql`lr.compliance_percentage ASC NULLS LAST`) :
          filters.sortBy === 'status' ? (filters.sortDirection === 'desc' ? sql`rs.label DESC` : sql`rs.label ASC`) :
          filters.sortBy === 'updatedAt' ? (filters.sortDirection === 'desc' ? sql`lr.updated_at DESC NULLS LAST` : sql`lr.updated_at ASC NULLS LAST`) :
          filters.sortBy === 'updatedBy' ? (filters.sortDirection === 'desc' ? sql`modifier.username DESC NULLS LAST` : sql`modifier.username ASC NULLS LAST`) :
          sql`u.username ASC NULLS LAST`}
      LIMIT ${limit} OFFSET ${offset}
    `;
    
    const results = await db.execute(query);
    const rows = results.rows as any[];
    
    const total = rows.length > 0 ? Number(rows[0].total_count) : 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    
    const reviews = rows.map(({ total_count, ...rest }) => rest);
    
    return { reviews, total, totalPages };
  }

  async getRedeterminationReviewsWithHistory(filters: { search?: string; status?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string }): Promise<any[]> {
    const result = await this.getRedeterminationReviewsList({ ...filters, limit: 9999 });
    
    const reviewsWithHistory = await Promise.all(
      result.reviews.map(async (review) => {
        const history = await this.getRedeterminationReviewHistory(review.id);
        return {
          ...review,
          history
        };
      })
    );
    
    return reviewsWithHistory;
  }

  async getRedeterminationReviewsHistoryExport(filters: { search?: string; status?: string; outcome?: string; sortBy?: string }): Promise<any[]> {
    const query = sql`
      SELECT 
        rr.id,
        u.first_name || ' ' || u.last_name AS enrollee_name,
        e.medicaid_id,
        u.email,
        rr.review_period_start,
        rr.review_period_end,
        rr.review_date,
        rr.next_review_due,
        rr.state_id,
        rs.state_label,
        (rr.compliance_summary->>'compliantMonths')::int AS compliant_months,
        (rr.compliance_summary->>'totalMonths')::int AS total_months,
        reviewer.first_name || ' ' || reviewer.last_name AS reviewed_by_name,
        rr.review_notes,
        rr.created_at
      FROM redetermination_reviews rr
      JOIN users u ON rr.user_id = u.id
      JOIN enrollees e ON rr.user_id = e.user_id
      LEFT JOIN users reviewer ON rr.reviewed_by = reviewer.id
      LEFT JOIN redetermination_states rs ON rr.state_id = rs.id
      WHERE 1=1
        ${filters.search ? sql`AND (LOWER(u.first_name || ' ' || u.last_name) LIKE LOWER(${'%' + filters.search + '%'}) 
          OR LOWER(e.medicaid_id) LIKE LOWER(${'%' + filters.search + '%'})
          OR LOWER(u.email) LIKE LOWER(${'%' + filters.search + '%'}))` : sql``}
        ${filters.status ? sql`AND rr.state_id = ${filters.status}` : sql``}
      ORDER BY 
        ${filters.sortBy === 'email' ? sql`u.email` : 
          filters.sortBy === 'username' ? sql`u.username` :
          filters.sortBy === 'medicaidId' ? sql`e.medicaid_id` :
          filters.sortBy === 'reviewDate' ? sql`rr.review_date DESC NULLS LAST` :
          filters.sortBy === 'status' ? sql`rs.state_label` :
          sql`rr.created_at DESC`}
    `;
    
    const results = await db.execute(query);
    return results.rows as any[];
  }
}

export const redeterminationStorage = new RedeterminationStorage();
