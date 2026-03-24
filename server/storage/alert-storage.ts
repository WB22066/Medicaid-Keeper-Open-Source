import { 
  users,
  activities,
  alertDetectionJobs, 
  alertRules, 
  monthlyComplianceHistory,
  userAlerts,
  userAlertActivities,
  notificationTemplates,
  redeterminationStates,
  redeterminationConfig,
  medicaidExemptions,
  enrollees
} from "@shared/schema";
import { db } from "../db";
import { eq, sql, and, or } from "drizzle-orm";
import type { IAlertStorage } from "./interfaces";
import { appConfig } from '../config/app-config';
import bcrypt from "bcrypt";

export class AlertStorage implements IAlertStorage {
  async createAlertJob(jobData: { attachmentId?: string; activityId: string; userId: string; s3Bucket?: string; s3Key?: string; fileType?: string }): Promise<any> {
    const [job] = await db.insert(alertDetectionJobs).values({
      attachmentId: jobData.attachmentId || null,
      activityId: jobData.activityId,
      userId: jobData.userId,
      s3Bucket: jobData.s3Bucket || null,
      s3Key: jobData.s3Key || null,
      fileType: jobData.fileType || null,
      status: 'queued',
    }).returning();
    return job;
  }

  async getAlertJob(jobId: string): Promise<any> {
    const [job] = await db.select().from(alertDetectionJobs).where(eq(alertDetectionJobs.id, jobId));
    return job;
  }

  async updateAlertJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] }, fromStatus?: string): Promise<{ success: boolean; job?: any }> {
    const updateData: any = { status };
    
    if (updates) {
      if (updates.startedAt) updateData.startedAt = updates.startedAt;
      if (updates.completedAt) updateData.completedAt = updates.completedAt;
      if (updates.errorMessage) updateData.errorMessage = updates.errorMessage;
      if (updates.suspicionScore !== undefined) updateData.suspicionScore = updates.suspicionScore;
      if (updates.flagsDetected !== undefined) updateData.flagsDetected = updates.flagsDetected;
      if (updates.alertFlagDetails !== undefined) updateData.alertFlagDetails = updates.alertFlagDetails;
    }
    
    const whereClause = fromStatus 
      ? sql`${alertDetectionJobs.id} = ${jobId} AND ${alertDetectionJobs.status} = ${fromStatus}`
      : eq(alertDetectionJobs.id, jobId);
    
    const result = await db
      .update(alertDetectionJobs)
      .set(updateData)
      .where(whereClause)
      .returning();
    
    return {
      success: result.length > 0,
      job: result[0]
    };
  }

  async getQueuedAlertJobs(): Promise<any[]> {
    return await db
      .select()
      .from(alertDetectionJobs)
      .where(eq(alertDetectionJobs.status, 'queued'))
      .orderBy(sql`${alertDetectionJobs.createdAt} ASC`);
  }
  
  async deleteAlertJob(jobId: string): Promise<boolean> {
    const result = await db
      .delete(alertDetectionJobs)
      .where(eq(alertDetectionJobs.id, jobId));
    return result.rowCount > 0;
  }
  
  async createUserAlert(
    alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any },
    activityIds: string[]
  ): Promise<any> {
    const [alert] = await db
      .insert(userAlerts)
      .values({
        userId: alertData.userId,
        year: alertData.year,
        month: alertData.month,
        alertType: alertData.alertType,
        severity: alertData.severity,
        points: alertData.points,
        message: alertData.message,
        metadata: alertData.metadata || null,
        reviewStatus: 'pending',
      })
      .returning();
    
    if (activityIds.length > 0) {
      await db.insert(userAlertActivities).values(
        activityIds.map(activityId => ({
          userAlertId: alert.id,
          activityId,
          role: 'primary',
        }))
      );
    }
    
    return alert;
  }
  
  async getUserAlertsForMonth(userId: string, year: number, month: number): Promise<any[]> {
    const alerts = await db
      .select()
      .from(userAlerts)
      .where(
        sql`${userAlerts.userId} = ${userId} AND ${userAlerts.year} = ${year} AND ${userAlerts.month} = ${month}`
      )
      .orderBy(sql`${userAlerts.createdAt} DESC`);
    
    return alerts;
  }
  
  async getUserAlertsWithActivities(userId: string): Promise<any[]> {
    const alerts = await db
      .select()
      .from(userAlerts)
      .where(sql`${userAlerts.userId} = ${userId}`)
      .orderBy(sql`${userAlerts.year} DESC, ${userAlerts.month} DESC, ${userAlerts.createdAt} DESC`);
    
    const alertsWithActivities = await Promise.all(
      alerts.map(async (alert) => {
        const relatedActivities = await db
          .select({
            activity: activities,
            role: userAlertActivities.role,
          })
          .from(userAlertActivities)
          .innerJoin(activities, sql`${activities.id} = ${userAlertActivities.activityId}`)
          .where(sql`${userAlertActivities.userAlertId} = ${alert.id}`);
        
        return {
          ...alert,
          activities: relatedActivities.map(ra => ra.activity),
        };
      })
    );
    
    return alertsWithActivities;
  }
  
  async clearUserAlertsForMonth(userId: string, year: number, month: number): Promise<void> {
    await db
      .delete(userAlerts)
      .where(
        sql`${userAlerts.userId} = ${userId} AND ${userAlerts.year} = ${year} AND ${userAlerts.month} = ${month}`
      );
  }
  
  async clearActivityLevelAlerts(activityId: string): Promise<void> {
    await db
      .delete(userAlerts)
      .where(
        sql`${userAlerts.id} IN (
          SELECT DISTINCT ${userAlertActivities.userAlertId} 
          FROM ${userAlertActivities} 
          WHERE ${userAlertActivities.activityId} = ${activityId}
        ) AND ${userAlerts.metadata}->>'source' = 'activity_level_detection'`
      );
  }
  
  async replaceUserAlertsForMonth(
    userId: string,
    year: number,
    month: number,
    alerts: Array<{ alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }; activityIds: string[] }>
  ): Promise<void> {
    await db.transaction(async (tx) => {
      await tx
        .delete(userAlerts)
        .where(
          sql`${userAlerts.userId} = ${userId} 
              AND ${userAlerts.year} = ${year} 
              AND ${userAlerts.month} = ${month}
              AND ${userAlerts.metadata}->>'source' = 'monthly_analysis'`
        );
      
      for (const { alertData, activityIds } of alerts) {
        const [alert] = await tx
          .insert(userAlerts)
          .values({
            userId: alertData.userId,
            year: alertData.year,
            month: alertData.month,
            alertType: alertData.alertType,
            severity: alertData.severity,
            points: alertData.points,
            message: alertData.message,
            metadata: alertData.metadata || null,
            reviewStatus: 'pending',
          })
          .returning();
        
        if (activityIds.length > 0) {
          await tx.insert(userAlertActivities).values(
            activityIds.map(activityId => ({
              userAlertId: alert.id,
              activityId,
              role: 'primary',
            }))
          );
        }
      }
    });
  }
  
  async ensureDefaultRulesExist(): Promise<void> {
    // No-op: DEFAULT rules are now seeded via SQL/prod/seed_alert_rules.sql
    // This method is kept for backwards compatibility but does nothing
    // The SQL seed script runs during ensureMonthlyComplianceViewExists()
  }
  
  async ensureMonthlyComplianceViewExists(): Promise<void> {
    const totalStartTime = Date.now();
    console.log(`\n🚀 [STARTUP TIMING] ensureMonthlyComplianceViewExists() started at ${new Date().toISOString()}`);
    
    const fs = await import('fs/promises');
    const path = await import('path');
    
    const isProduction = process.env.NODE_ENV === 'production';
    const runSeeds = process.env.RUN_DB_SEEDS === 'true';
    
    type DbScript = { name: string; file: string; conditionalCheck?: string };
    
    // Essential scripts - always run (views, triggers, functions needed for app to work)
    // Note: One-time migration scripts (create_notification_templates_table, add_variables_schema_column, 
    // create_mobile_refresh_tokens_table) have been moved to SQL/prod as they only need to run once
    const essentialScripts: DbScript[] = [
      { name: 'Monthly compliance VIEW', file: 'create_monthly_compliance_view.sql' },
      { name: 'Audit triggers', file: 'deploy_audit_triggers.sql' },
      { name: 'Business logic triggers', file: 'deploy_business_triggers.sql' },
      { name: 'Notification preferences trigger', file: 'create_notification_preferences_trigger.sql' },
      { name: 'Batch redetermination function', file: 'batch_create_redetermination_reviews.sql' },
      { name: 'Modified date triggers', file: 'create_modified_date_triggers.sql' },
    ];
    
    // Seed scripts - only run in development OR when RUN_DB_SEEDS=true in production
    // Each script has a conditionalCheck that skips execution if data already exists
    const seedScripts: DbScript[] = [
      { name: 'Redetermination states seed', file: 'seed_redetermination_states.sql', conditionalCheck: 'redet_states' },
      { name: 'Medicaid exemptions seed', file: 'seed_medicaid_exemptions.sql', conditionalCheck: 'exemptions' },
      { name: 'Redetermination config seed', file: 'seed_redetermination_config.sql', conditionalCheck: 'redet_config' },
      { name: 'Alert rules seed', file: 'seed_alert_rules.sql', conditionalCheck: 'alert_rules' },
      { name: 'Notification preferences backfill', file: 'backfill_notification_preferences.sql' },
      { name: 'Notification templates seed', file: 'seed_notification_templates.sql', conditionalCheck: 'templates' },
      { name: 'Notification templates variables backfill', file: 'backfill_template_variables.sql' },
    ];
    
    // Determine which scripts to run
    const shouldRunSeeds = !isProduction || runSeeds;
    const scripts = shouldRunSeeds 
      ? [...essentialScripts, ...seedScripts]
      : essentialScripts;
    
    console.log(`⏱️  [TIMING] Will run ${scripts.length} scripts (essential: ${essentialScripts.length}, seeds: ${shouldRunSeeds ? seedScripts.length : 0})`);
    
    if (isProduction && !runSeeds) {
      console.log('⏭️  Production mode: Skipping seed scripts (set RUN_DB_SEEDS=true to run seeds)');
    } else if (isProduction && runSeeds) {
      console.log('🌱 Production mode: Running seeds (RUN_DB_SEEDS=true)');
    }
    
    for (let i = 0; i < scripts.length; i++) {
      const script = scripts[i];
      const scriptStartTime = Date.now();
      
      try {
        // Check if data already exists for conditional seeds (skip if exists)
        if (script.conditionalCheck) {
          const checkStartTime = Date.now();
          let shouldSkip = false;
          let skipReason = '';
          
          switch (script.conditionalCheck) {
            case 'templates':
              const existingTemplates = await db.select().from(notificationTemplates).limit(1);
              if (existingTemplates.length > 0) {
                shouldSkip = true;
                skipReason = 'templates already exist';
              }
              break;
            case 'redet_states':
              const existingStates = await db.select().from(redeterminationStates).where(eq(redeterminationStates.medicaidState, 'DEFAULT')).limit(1);
              if (existingStates.length > 0) {
                shouldSkip = true;
                skipReason = 'DEFAULT states already exist';
              }
              break;
            case 'exemptions':
              const existingExemptions = await db.select().from(medicaidExemptions).where(eq(medicaidExemptions.state, 'DEFAULT')).limit(1);
              if (existingExemptions.length > 0) {
                shouldSkip = true;
                skipReason = 'DEFAULT exemptions already exist';
              }
              break;
            case 'redet_config':
              const existingConfig = await db.select().from(redeterminationConfig).where(eq(redeterminationConfig.state, 'DEFAULT')).limit(1);
              if (existingConfig.length > 0) {
                shouldSkip = true;
                skipReason = 'DEFAULT config already exists';
              }
              break;
            case 'alert_rules':
              const existingRules = await db.select().from(alertRules).where(eq(alertRules.state, 'DEFAULT')).limit(1);
              if (existingRules.length > 0) {
                shouldSkip = true;
                skipReason = 'DEFAULT alert rules already exist';
              }
              break;
          }
          
          const checkDuration = Date.now() - checkStartTime;
          console.log(`⏱️  [TIMING] [${i+1}/${scripts.length}] Conditional check for ${script.name} took ${checkDuration}ms`);
          
          if (shouldSkip) {
            console.log(`⏭️  Skipping ${script.name} - ${skipReason}`);
            continue;
          }
        }
        
        console.log(`📂 [${i+1}/${scripts.length}] Deploying ${script.name} from: ${script.file}`);
        
        const fileReadStart = Date.now();
        const sqlPath = path.join(process.cwd(), 'SQL', 'startup', script.file);
        const scriptSQL = await fs.readFile(sqlPath, 'utf-8');
        const fileReadDuration = Date.now() - fileReadStart;
        
        const sqlExecStart = Date.now();
        await db.execute(sql.raw(scriptSQL));
        const sqlExecDuration = Date.now() - sqlExecStart;
        
        const totalScriptDuration = Date.now() - scriptStartTime;
        console.log(`✅ [TIMING] ${script.name} - file read: ${fileReadDuration}ms, SQL exec: ${sqlExecDuration}ms, TOTAL: ${totalScriptDuration}ms`);
      } catch (error) {
        const errorDuration = Date.now() - scriptStartTime;
        console.error(`❌ Failed to deploy ${script.name} after ${errorDuration}ms:`);
        console.error('   Error type:', error instanceof Error ? error.constructor.name : typeof error);
        console.error('   Error message:', error instanceof Error ? error.message : String(error));
        if (error instanceof Error && error.stack) {
          console.error('   Stack trace:', error.stack);
        }
      }
    }
    
    const totalDuration = Date.now() - totalStartTime;
    console.log(`🎉 [TIMING] Database objects deployment complete - TOTAL TIME: ${totalDuration}ms (${(totalDuration/1000).toFixed(2)}s)\n`);

    try {
      const anyAdmin = await db.select().from(users).where(eq(users.isAdmin, true)).limit(1);
      if (anyAdmin.length === 0) {
        const adminEmail = process.env.ADMIN_EMAIL || process.env.APP_ADMIN_EMAIL || 'admin@localhost';
        const adminUsername = process.env.ADMIN_USERNAME || 'admin';
        const adminPassword = process.env.ADMIN_PASSWORD || 'admin';
        const hashedPassword = await bcrypt.hash(adminPassword, 10);
        await db.insert(users).values({
          email: adminEmail,
          username: adminUsername,
          password: hashedPassword,
          firstName: 'Admin',
          lastName: '',
          isAdmin: true,
          userRole: 'admin',
          emailVerified: true,
          preferredLanguage: 'en',
          timezone: 'America/New_York',
        });
        if (!process.env.ADMIN_PASSWORD) {
          console.log(`⚠️  Default admin account created (username: ${adminUsername}, password: admin) — CHANGE PASSWORD IMMEDIATELY`);
        } else {
          console.log(`✅ Admin account created (username: ${adminUsername}, email: ${adminEmail})`);
        }
      }
    } catch (adminError) {
      console.error('❌ Failed to bootstrap admin account:', adminError instanceof Error ? adminError.message : String(adminError));
    }
  }
  
  async ensureStateRulesExist(state: string): Promise<void> {
    const existing = await db
      .select()
      .from(alertRules)
      .where(eq(alertRules.state, state))
      .limit(1);
    
    if (existing.length > 0) {
      return;
    }
    
    const defaultRules = await db
      .select()
      .from(alertRules)
      .where(eq(alertRules.state, "DEFAULT"));
    
    if (defaultRules.length === 0) {
      console.error(`❌ No DEFAULT rules found to copy for state ${state}`);
      return;
    }
    
    const stateRules = defaultRules.map(rule => ({
      state,
      ruleCode: rule.ruleCode,
      ruleName: rule.ruleName,
      ruleType: rule.ruleType,
      description: rule.description,
      thresholds: rule.thresholds,
      points: rule.points,
      active: rule.active,
    }));
    
    await db.insert(alertRules).values(stateRules);
    console.log(`✅ Created alert rules for state ${state} (${stateRules.length} rules)`);
  }
  
  async getAlertRulesByState(state: string): Promise<any[]> {
    const rules = await db
      .select()
      .from(alertRules)
      .where(eq(alertRules.state, state))
      .orderBy(alertRules.ruleCode);
    return rules;
  }

  async getUniqueAlertTypes(): Promise<string[]> {
    const result = await db
      .selectDistinct({ ruleName: alertRules.ruleName })
      .from(alertRules)
      .where(eq(alertRules.state, 'DEFAULT'))
      .orderBy(alertRules.ruleName);
    return result.map(r => r.ruleName);
  }
  
  async updateAlertRule(ruleId: string, updates: { thresholds?: Record<string, any>; points?: number; active?: boolean }): Promise<any> {
    const updateData: any = {};
    if (updates.thresholds !== undefined) updateData.thresholds = updates.thresholds;
    if (updates.points !== undefined) updateData.points = updates.points;
    if (updates.active !== undefined) updateData.active = updates.active;
    updateData.updatedAt = new Date();
    
    const [updated] = await db
      .update(alertRules)
      .set(updateData)
      .where(eq(alertRules.id, ruleId))
      .returning();
    
    return updated;
  }
  
  async resetStateRulesToDefaults(state: string): Promise<void> {
    await db
      .delete(alertRules)
      .where(eq(alertRules.state, state));
    
    if (state === 'DEFAULT') {
      await this.ensureDefaultRulesExist();
    } else {
      await this.ensureStateRulesExist(state);
    }
    console.log(`✅ Reset alert rules for state ${state} to DEFAULT values`);
  }
  
  async getEnrolleesWithAlerts(filters: { state?: string; search?: string; complianceStatus?: string; alertSeverity?: string; alertReviewStatus?: string; month?: string; viewTab?: string }): Promise<any[]> {
    const conditions: any[] = [];
    
    if (filters.state && filters.state !== 'all') {
      conditions.push(sql`${enrollees.medicaidState} = ${filters.state}`);
    }
    
    if (filters.search) {
      const searchTerm = `%${filters.search.toLowerCase()}%`;
      conditions.push(
        sql`(LOWER(${users.firstName} || ' ' || ${users.lastName}) LIKE ${searchTerm} OR LOWER(${enrollees.medicaidId}) LIKE ${searchTerm})`
      );
    }
    
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;
    
    let monthCondition: any;
    
    if (!filters.month || filters.month === 'current') {
      monthCondition = sql`${monthlyComplianceHistory.year} = ${currentYear} AND ${monthlyComplianceHistory.month} = ${currentMonth}`;
    } else if (filters.month === 'last-month') {
      const lastMonth = new Date();
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      const lastMonthYear = lastMonth.getFullYear();
      const lastMonthNum = lastMonth.getMonth() + 1;
      monthCondition = sql`${monthlyComplianceHistory.year} = ${lastMonthYear} AND ${monthlyComplianceHistory.month} = ${lastMonthNum}`;
    } else if (filters.month === 'last-3-months') {
      const threeMonthsAgo = new Date();
      threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 2);
      const startYear = threeMonthsAgo.getFullYear();
      const startMonth = threeMonthsAgo.getMonth() + 1;
      
      monthCondition = sql`(
        (${monthlyComplianceHistory.year} = ${startYear} AND ${monthlyComplianceHistory.month} >= ${startMonth})
        OR (${monthlyComplianceHistory.year} > ${startYear} AND ${monthlyComplianceHistory.year} <= ${currentYear})
        OR (${monthlyComplianceHistory.year} = ${currentYear} AND ${monthlyComplianceHistory.month} <= ${currentMonth})
      )`;
    } else if (filters.month === 'last-12-months') {
      const twelveMonthsAgo = new Date();
      twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 11);
      const startYear = twelveMonthsAgo.getFullYear();
      const startMonth = twelveMonthsAgo.getMonth() + 1;
      
      monthCondition = sql`(
        (${monthlyComplianceHistory.year} = ${startYear} AND ${monthlyComplianceHistory.month} >= ${startMonth})
        OR (${monthlyComplianceHistory.year} > ${startYear} AND ${monthlyComplianceHistory.year} <= ${currentYear})
        OR (${monthlyComplianceHistory.year} = ${currentYear} AND ${monthlyComplianceHistory.month} <= ${currentMonth})
      )`;
    } else if (filters.month === 'all') {
      monthCondition = sql`1=1`;
    } else {
      const [yearStr, monthStr] = filters.month.split('-');
      const targetYear = parseInt(yearStr);
      const targetMonth = parseInt(monthStr);
      monthCondition = sql`${monthlyComplianceHistory.year} = ${targetYear} AND ${monthlyComplianceHistory.month} = ${targetMonth}`;
    }
    
    let query = db
      .select({
        id: users.id,
        username: users.username,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        medicaidState: sql<string>`${enrollees.medicaidState}`.as('medicaid_state'),
        medicaidId: sql<string>`${enrollees.medicaidId}`.as('medicaid_id'),
        year: monthlyComplianceHistory.year,
        month: monthlyComplianceHistory.month,
        complianceStatus: monthlyComplianceHistory.complianceStatus,
        reportedHours: monthlyComplianceHistory.totalHours,
        requiredHours: monthlyComplianceHistory.requiredHours,
        exemptionName: monthlyComplianceHistory.exemptionName,
        reason: monthlyComplianceHistory.reason,
        daysInMonth: monthlyComplianceHistory.daysInMonth,
        exemptDays: monthlyComplianceHistory.exemptDays,
        eligibleDays: monthlyComplianceHistory.eligibleDays,
        baseRequiredHours: monthlyComplianceHistory.baseRequiredHours,
        nextRedeterminationDue: monthlyComplianceHistory.nextRedeterminationDue,
        lastRedeterminationDate: monthlyComplianceHistory.lastRedeterminationDate,
        activityCount: sql<number>`(
          SELECT COUNT(*)::int
          FROM activities
          WHERE activities.user_id = ${monthlyComplianceHistory.userId}
            AND EXTRACT(YEAR FROM activities.activity_start_date) = ${monthlyComplianceHistory.year}
            AND EXTRACT(MONTH FROM activities.activity_start_date) = ${monthlyComplianceHistory.month}
        )`.as('activity_count'),
        alertCount: sql<number>`(
          SELECT COUNT(*)::int
          FROM user_alerts
          WHERE user_alerts.user_id = ${users.id}
        )`.as('alert_count'),
        maxSeverity: sql<string>`(
          SELECT 
            CASE MAX(
              CASE severity
                WHEN 'critical' THEN 4
                WHEN 'high' THEN 3
                WHEN 'medium' THEN 2
                WHEN 'low' THEN 1
                ELSE 0
              END
            )
            WHEN 4 THEN 'critical'
            WHEN 3 THEN 'high'
            WHEN 2 THEN 'medium'
            WHEN 1 THEN 'low'
            ELSE NULL
            END
          FROM user_alerts
          WHERE user_alerts.user_id = ${users.id}
        )`.as('max_severity'),
      })
      .from(users)
      .leftJoin(enrollees, eq(enrollees.userId, users.id))
      .leftJoin(
        monthlyComplianceHistory,
        sql`${monthlyComplianceHistory.userId} = ${users.id} AND ${monthCondition}`
      );
    
    if (conditions.length > 0) {
      query = query.where(sql`${sql.join(conditions, sql.raw(' AND '))}`);
    }
    
    let results = await query;
    
    console.log(`🔍 STORAGE: Initial query returned ${results.length} results`);
    
    results = results.filter(r => r.complianceStatus !== null);
    
    console.log(`🔍 STORAGE: After filtering null compliance: ${results.length} results`);
    
    if (results.length > 0) {
      const statusSamples = results.slice(0, 5).map(r => ({
        name: `${r.firstName} ${r.lastName}`,
        status: r.complianceStatus,
        statusType: typeof r.complianceStatus,
        statusLower: r.complianceStatus?.toLowerCase()
      }));
      console.log(`🔍 STORAGE: Sample complianceStatus values:`, JSON.stringify(statusSamples, null, 2));
    }
    
    if (filters.complianceStatus && filters.complianceStatus !== 'all') {
      const filterValue = filters.complianceStatus.toLowerCase();
      results = results.filter(r => r.complianceStatus?.toLowerCase() === filterValue);
      console.log(`🔍 STORAGE: After complianceStatus filter (${filterValue}): ${results.length} results`);
    }
    
    console.log(`🔍 STORAGE: viewTab = "${filters.viewTab}"`);
    if (filters.viewTab && filters.viewTab !== 'all') {
      const viewTab = filters.viewTab.toLowerCase();
      console.log(`🔍 STORAGE: Applying viewTab filter: ${viewTab}`);
      
      if (viewTab === 'compliant') {
        const beforeCount = results.length;
        results = results.filter(r => r.complianceStatus?.toLowerCase() === 'compliant');
        console.log(`🔍 STORAGE: Compliant filter - before: ${beforeCount}, after: ${results.length}`);
      } else if (viewTab === 'non-compliant') {
        const beforeCount = results.length;
        results = results.filter(r => r.complianceStatus?.toLowerCase() === 'non-compliant');
        console.log(`🔍 STORAGE: Non-Compliant filter - before: ${beforeCount}, after: ${results.length}`);
      } else if (viewTab === 'exempt') {
        const beforeCount = results.length;
        results = results.filter(r => r.complianceStatus?.toLowerCase() === 'exempt');
        console.log(`🔍 STORAGE: Exempt filter - before: ${beforeCount}, after: ${results.length}`);
      } else if (viewTab === 'alerts') {
        let monthConditionsForAlerts: any[] = [];
        
        if (!filters.month || filters.month === 'current') {
          monthConditionsForAlerts.push(eq(userAlerts.year, currentYear));
          monthConditionsForAlerts.push(eq(userAlerts.month, currentMonth));
        } else if (filters.month === 'last-month') {
          const lastMonth = new Date();
          lastMonth.setMonth(lastMonth.getMonth() - 1);
          const lastMonthYear = lastMonth.getFullYear();
          const lastMonthNum = lastMonth.getMonth() + 1;
          monthConditionsForAlerts.push(eq(userAlerts.year, lastMonthYear));
          monthConditionsForAlerts.push(eq(userAlerts.month, lastMonthNum));
        } else if (filters.month === 'last-3-months' || filters.month === 'last-12-months') {
          const monthsBack = filters.month === 'last-3-months' ? 2 : 11;
          const startDate = new Date();
          startDate.setMonth(startDate.getMonth() - monthsBack);
          const startYear = startDate.getFullYear();
          const startMonth = startDate.getMonth() + 1;
          
          monthConditionsForAlerts.push(
            sql`(
              (${userAlerts.year} = ${startYear} AND ${userAlerts.month} >= ${startMonth})
              OR (${userAlerts.year} > ${startYear} AND ${userAlerts.year} <= ${currentYear})
              OR (${userAlerts.year} = ${currentYear} AND ${userAlerts.month} <= ${currentMonth})
            )`
          );
        } else if (filters.month !== 'all') {
          const [yearStr, monthStr] = filters.month.split('-');
          const targetYear = parseInt(yearStr);
          const targetMonth = parseInt(monthStr);
          monthConditionsForAlerts.push(eq(userAlerts.year, targetYear));
          monthConditionsForAlerts.push(eq(userAlerts.month, targetMonth));
        }
        
        const userIdsWithAlerts = await db
          .selectDistinct({ userId: userAlerts.userId })
          .from(userAlerts)
          .where(monthConditionsForAlerts.length > 0 ? and(...monthConditionsForAlerts) : undefined);
        
        const usersWithAlertsSet = new Set(userIdsWithAlerts.map(r => r.userId));
        
        results = results.filter(r => usersWithAlertsSet.has(r.id));
      }
    }
    
    if (filters.alertSeverity && filters.alertSeverity !== 'all') {
      let monthConditionsOnly: any[] = [];
      
      if (!filters.month || filters.month === 'current') {
        monthConditionsOnly.push(eq(userAlerts.year, currentYear));
        monthConditionsOnly.push(eq(userAlerts.month, currentMonth));
      } else if (filters.month === 'last-month') {
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        const lastMonthYear = lastMonth.getFullYear();
        const lastMonthNum = lastMonth.getMonth() + 1;
        monthConditionsOnly.push(eq(userAlerts.year, lastMonthYear));
        monthConditionsOnly.push(eq(userAlerts.month, lastMonthNum));
      } else if (filters.month === 'last-3-months' || filters.month === 'last-12-months') {
        const monthsBack = filters.month === 'last-3-months' ? 2 : 11;
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - monthsBack);
        const startYear = startDate.getFullYear();
        const startMonth = startDate.getMonth() + 1;
        
        monthConditionsOnly.push(
          sql`(
            (${userAlerts.year} = ${startYear} AND ${userAlerts.month} >= ${startMonth})
            OR (${userAlerts.year} > ${startYear} AND ${userAlerts.year} <= ${currentYear})
            OR (${userAlerts.year} = ${currentYear} AND ${userAlerts.month} <= ${currentMonth})
          )`
        );
      } else if (filters.month !== 'all') {
        const [yearStr, monthStr] = filters.month.split('-');
        const targetYear = parseInt(yearStr);
        const targetMonth = parseInt(monthStr);
        monthConditionsOnly.push(eq(userAlerts.year, targetYear));
        monthConditionsOnly.push(eq(userAlerts.month, targetMonth));
      }
      
      const userIdsWithMatchingAlerts = await db
        .selectDistinct({ userId: userAlerts.userId })
        .from(userAlerts)
        .where(and(eq(userAlerts.severity, filters.alertSeverity), ...(monthConditionsOnly.length > 0 ? monthConditionsOnly : [])));
      
      const usersWithMatchingAlertsSet = new Set(userIdsWithMatchingAlerts.map(r => r.userId));
      
      results = results.filter(r => usersWithMatchingAlertsSet.has(r.id));
    }
    
    if (filters.alertReviewStatus && filters.alertReviewStatus !== 'all') {
      let monthConditionsOnly: any[] = [];
      
      if (!filters.month || filters.month === 'current') {
        monthConditionsOnly.push(eq(userAlerts.year, currentYear));
        monthConditionsOnly.push(eq(userAlerts.month, currentMonth));
      } else if (filters.month === 'last-month') {
        const lastMonth = new Date();
        lastMonth.setMonth(lastMonth.getMonth() - 1);
        const lastMonthYear = lastMonth.getFullYear();
        const lastMonthNum = lastMonth.getMonth() + 1;
        monthConditionsOnly.push(eq(userAlerts.year, lastMonthYear));
        monthConditionsOnly.push(eq(userAlerts.month, lastMonthNum));
      } else if (filters.month === 'last-3-months' || filters.month === 'last-12-months') {
        const monthsBack = filters.month === 'last-3-months' ? 2 : 11;
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - monthsBack);
        const startYear = startDate.getFullYear();
        const startMonth = startDate.getMonth() + 1;
        
        monthConditionsOnly.push(
          sql`(
            (${userAlerts.year} = ${startYear} AND ${userAlerts.month} >= ${startMonth})
            OR (${userAlerts.year} > ${startYear} AND ${userAlerts.year} <= ${currentYear})
            OR (${userAlerts.year} = ${currentYear} AND ${userAlerts.month} <= ${currentMonth})
          )`
        );
      } else if (filters.month !== 'all') {
        const [yearStr, monthStr] = filters.month.split('-');
        const targetYear = parseInt(yearStr);
        const targetMonth = parseInt(monthStr);
        monthConditionsOnly.push(eq(userAlerts.year, targetYear));
        monthConditionsOnly.push(eq(userAlerts.month, targetMonth));
      }
      
      const userIdsWithMatchingAlerts = await db
        .selectDistinct({ userId: userAlerts.userId })
        .from(userAlerts)
        .where(and(eq(userAlerts.reviewStatus, filters.alertReviewStatus), ...(monthConditionsOnly.length > 0 ? monthConditionsOnly : [])));
      
      const usersWithMatchingAlertsSet = new Set(userIdsWithMatchingAlerts.map(r => r.userId));
      
      results = results.filter(r => usersWithMatchingAlertsSet.has(r.id));
    }
    
    if (filters.month === 'last-3-months' || filters.month === 'last-12-months' || filters.month === 'all') {
      const enrolleeMap = new Map<string, any>();
      
      results.forEach(row => {
        if (!enrolleeMap.has(row.id)) {
          enrolleeMap.set(row.id, {
            id: row.id,
            username: row.username,
            firstName: row.firstName,
            lastName: row.lastName,
            email: row.email,
            medicaidState: row.medicaidState,
            medicaidId: row.medicaidId,
            totalMonths: 0,
            compliantMonths: 0,
            alertCount: row.alertCount || 0,
            maxSeverity: row.maxSeverity || null,
            nextRedeterminationDue: row.nextRedeterminationDue,
            lastRedeterminationDate: row.lastRedeterminationDate
          });
        }
        
        const enrollee = enrolleeMap.get(row.id);
        enrollee.totalMonths++;
        if (row.complianceStatus === 'Compliant' || row.complianceStatus === 'Exempt' || row.complianceStatus === 'Not Required') {
          enrollee.compliantMonths++;
        }
      });
      
      return Array.from(enrolleeMap.values());
    }
    
    return results;
  }
  
  async getEnrolleeAlertDetails(userId: string, yearMonth?: string): Promise<any[]> {
    let query = db
      .select()
      .from(userAlerts)
      .where(eq(userAlerts.userId, userId));
    
    if (yearMonth) {
      const [year, month] = yearMonth.split('-').map(Number);
      query = query.where(
        sql`${userAlerts.year} = ${year} AND ${userAlerts.month} = ${month}`
      ) as any;
    }
    
    const alerts = await query.orderBy(
      sql`${userAlerts.year} DESC, ${userAlerts.month} DESC, ${userAlerts.createdAt} DESC`
    );
    
    return alerts;
  }
  
  async updateAlertReview(alertId: string, reviewData: { reviewStatus: string; reviewNotes?: string; reviewedBy: string }): Promise<any> {
    const [updated] = await db
      .update(userAlerts)
      .set({
        reviewStatus: reviewData.reviewStatus,
        reviewNotes: reviewData.reviewNotes,
        reviewedBy: reviewData.reviewedBy,
        reviewedAt: new Date(),
      })
      .where(eq(userAlerts.id, alertId))
      .returning();
    
    return updated;
  }
}

export const alertStorage = new AlertStorage();
