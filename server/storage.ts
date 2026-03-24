import { type User, type InsertUser, type UpsertUser, type Activity, type InsertActivity, type RegisterUser, type LoginUser, type SmsMessage, type InsertUserLogin, type UserLogin, type ActivityAttachment, type InsertAttachment, type MedicaidExemption, type InsertMedicaidExemption, type UserExemptionHistory, type InsertUserExemptionHistory, type UserExemptionAttachment, type InsertUserExemptionAttachment, type ExemptionNote, type InsertExemptionNote, type UserRole, type CaseManager, type InsertCaseManager, type NotificationPreference, type InsertNotificationPreference, type NotificationTemplate, type InsertNotificationTemplate, type MobileRefreshToken, type InsertMobileRefreshToken, attachments, activityAttachments, smsMessages, activities } from "@shared/schema";
import { db } from "./db";
import { eq, sql, desc, and } from "drizzle-orm";
import { notificationStorage } from "./storage/notification-storage";
import { caseManagerStorage } from "./storage/case-manager-storage";
import { activityStorage } from "./storage/activity-storage";
import { smsAttachmentStorage } from "./storage/sms-attachment-storage";
import { redeterminationStorage } from "./storage/redetermination-storage";
import { exemptionStorage } from "./storage/exemption-storage";
import { alertStorage } from "./storage/alert-storage";
import { batchStorage } from "./storage/batch-storage";
import { complianceStorage } from "./storage/compliance-storage";
import { dashboardStorage } from "./storage/dashboard-storage";
import { userStorage } from "./storage/user-storage";
import { mobileStorageModule } from "./storage/mobile-storage";
import { type IStorage } from "./storage/interfaces";
import { MemStorage } from "./storage/mem-storage";

export type { IStorage };
export { MemStorage };

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    return userStorage.getUser(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return userStorage.getUserByUsername(username);
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return userStorage.getUserByEmail(email);
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined> {
    return userStorage.getUserByPhoneNumber(phoneNumber);
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    return userStorage.createUser(insertUser);
  }

  async updateUser(id: string, updates: Partial<InsertUser>): Promise<User | undefined> {
    return userStorage.updateUser(id, updates);
  }

  async updateMedicaidAccount(id: string, updates: { medicaidState?: string | null; medicaidId?: string | null; medicaidStartDate?: Date | null; medicaidEnrolledThroughDate?: Date | null }): Promise<User | undefined> {
    return userStorage.updateMedicaidAccount(id, updates);
  }

  async registerUser(userData: RegisterUser): Promise<User> {
    return userStorage.registerUser(userData);
  }

  async authenticateUser(credentials: LoginUser): Promise<User | null> {
    return userStorage.authenticateUser(credentials);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean> {
    return userStorage.changePassword(userId, currentPassword, newPassword);
  }

  async getAllUsers(): Promise<User[]> {
    return userStorage.getAllUsers();
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    return userStorage.upsertUser(userData);
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreference[]> {
    return notificationStorage.getNotificationPreferences(userId);
  }

  async upsertNotificationPreferences(userId: string, preferences: InsertNotificationPreference[]): Promise<void> {
    return notificationStorage.upsertNotificationPreferences(userId, preferences);
  }

  async provisionStateTemplates(stateCode: string): Promise<void> {
    return notificationStorage.provisionStateTemplates(stateCode);
  }

  async getTemplateForSending(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    return notificationStorage.getTemplateForSending(stateCode, templateType, channel, language);
  }

  async resetTemplateToDefault(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    return notificationStorage.resetTemplateToDefault(stateCode, templateType, channel, language);
  }

  async getTemplate(
    stateCode: string,
    templateType: string,
    channel: string,
    language: string
  ): Promise<NotificationTemplate | null> {
    return notificationStorage.getTemplate(stateCode, templateType, channel, language);
  }

  async updateTemplate(
    id: string,
    updates: Partial<InsertNotificationTemplate>,
    lastModifiedBy: string
  ): Promise<NotificationTemplate | undefined> {
    return notificationStorage.updateTemplate(id, updates, lastModifiedBy);
  }

  async listTemplates(
    stateCode?: string,
    templateType?: string,
    channel?: string
  ): Promise<NotificationTemplate[]> {
    return notificationStorage.listTemplates(stateCode, templateType, channel);
  }

  async deleteTemplate(id: string): Promise<boolean> {
    return notificationStorage.deleteTemplate(id);
  }

  async makeAdmin(userId: string): Promise<User | undefined> {
    return userStorage.makeAdmin(userId);
  }

  async removeAdmin(userId: string): Promise<User | undefined> {
    return userStorage.removeAdmin(userId);
  }

  async updateUserRole(userId: string, role: UserRole, assignedState?: string | null): Promise<User | undefined> {
    return userStorage.updateUserRole(userId, role, assignedState);
  }

  async deleteUser(userId: string): Promise<boolean> {
    return userStorage.deleteUser(userId);
  }

  async setPasswordResetToken(email: string, token: string, expiry: Date): Promise<boolean> {
    return userStorage.setPasswordResetToken(email, token, expiry);
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    return userStorage.getUserByResetToken(token);
  }

  async resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
    return userStorage.resetPasswordWithToken(token, newPassword);
  }

  async createActivity(userId: string, insertActivity: InsertActivity): Promise<Activity> {
    return activityStorage.createActivity(userId, insertActivity);
  }

  async getActivity(userId: string, activityId: string): Promise<Activity | undefined> {
    return activityStorage.getActivity(userId, activityId);
  }

  async getActivityById(activityId: string): Promise<Activity | undefined> {
    return activityStorage.getActivityById(activityId);
  }

  async getActivities(userId: string): Promise<(Activity & { suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] })[]> {
    return activityStorage.getActivities(userId);
  }

  async getActivitiesWithAttachments(userId: string): Promise<(Activity & { attachmentCount?: number })[]> {
    return activityStorage.getActivitiesWithAttachments(userId);
  }

  async getActivitiesForMonth(userId: string, year: number, month: number): Promise<(Activity & { attachmentCount?: number; firstAttachmentName?: string })[]> {
    return activityStorage.getActivitiesForMonth(userId, year, month);
  }

  async getActivitiesByDateRange(userId: string, startDate: Date, endDate: Date): Promise<Activity[]> {
    return activityStorage.getActivitiesByDateRange(userId, startDate, endDate);
  }

  async getActivitiesByMonth(userId: string, year: number, month: number): Promise<(Activity & { attachments?: ActivityAttachment[] })[]> {
    return activityStorage.getActivitiesByMonth(userId, year, month);
  }

  async getAvailableActivityMonths(userId: string): Promise<Array<{ year: number; month: number; count: number; monthName: string }>> {
    return activityStorage.getAvailableActivityMonths(userId);
  }

  async updateActivity(userId: string, id: string, updates: Partial<InsertActivity>): Promise<Activity | undefined> {
    return activityStorage.updateActivity(userId, id, updates);
  }

  async deleteActivity(userId: string, id: string): Promise<boolean> {
    try {
      // First, get all attachments for this activity to delete from S3
      const attachments = await this.getAttachmentsByActivity(id);
      
      // Delete files from S3 if AWS is available
      if (attachments.length > 0) {
        try {
          const { getAWSStorageService } = await import('./aws-s3');
          const awsStorage = getAWSStorageService();
          
          for (const attachment of attachments) {
            if (!awsStorage) continue;
            const deleteResult = await awsStorage.deleteFile(attachment.s3Key);
            if (deleteResult.success) {
              console.log(`✅ Deleted S3 file: ${attachment.s3Key}`);
            } else {
              console.warn(`⚠️ Failed to delete S3 file: ${attachment.s3Key} - ${deleteResult.error}`);
            }
          }
        } catch (awsError) {
          console.warn('⚠️ AWS not available, skipping S3 cleanup:', awsError);
        }
      }
      
      // Delete attachments from database
      await db
        .delete(activityAttachments)
        .where(eq(activityAttachments.activityId, id));
      
      // Update any SMS messages that reference this activity to set activityId to null
      await db
        .update(smsMessages)
        .set({ activityId: null })
        .where(sql`${smsMessages.activityId} = ${id}`);
      
      // Finally, delete the activity
      const result = await db
        .delete(activities)
        .where(sql`${activities.id} = ${id} AND ${activities.userId} = ${userId}`);
      
      console.log(`✅ Activity deleted (ID: ${id}): ${result.rowCount} activity, ${attachments.length} attachments cleaned up`);
      return (result.rowCount || 0) > 0;
    } catch (error) {
      console.error("Database delete error:", error);
      throw error;
    }
  }

  async createSmsMessage(smsData: any): Promise<SmsMessage> {
    return smsAttachmentStorage.createSmsMessage(smsData);
  }

  async getSmsMessages(userId?: string): Promise<SmsMessage[]> {
    return smsAttachmentStorage.getSmsMessages(userId);
  }

  async updateSmsMessage(id: string, updates: any): Promise<SmsMessage | undefined> {
    return smsAttachmentStorage.updateSmsMessage(id, updates);
  }

  async setEmailVerificationToken(email: string, token: string, expiry: Date): Promise<boolean> {
    return userStorage.setEmailVerificationToken(email, token, expiry);
  }

  async verifyEmail(token: string): Promise<User | null> {
    return userStorage.verifyEmail(token);
  }

  async getUserByVerificationToken(token: string): Promise<User | undefined> {
    return userStorage.getUserByVerificationToken(token);
  }

  async createUserLogin(loginData: InsertUserLogin): Promise<UserLogin> {
    return userStorage.createUserLogin(loginData);
  }

  async getUserLogins(userId: string, limit = 50): Promise<UserLogin[]> {
    return userStorage.getUserLogins(userId, limit);
  }

  async getRecentLogins(limit = 100): Promise<UserLogin[]> {
    return userStorage.getRecentLogins(limit);
  }

  // Activity attachment methods for AWS S3 storage
  async createAttachment(attachment: InsertAttachment): Promise<ActivityAttachment> {
    return smsAttachmentStorage.createAttachment(attachment);
  }

  async getAttachmentsByActivity(activityId: string): Promise<ActivityAttachment[]> {
    return smsAttachmentStorage.getAttachmentsByActivity(activityId);
  }

  async deleteAttachment(attachmentId: string): Promise<boolean> {
    return smsAttachmentStorage.deleteAttachment(attachmentId);
  }

  async getAttachment(attachmentId: string): Promise<ActivityAttachment | undefined> {
    return smsAttachmentStorage.getAttachment(attachmentId);
  }

  async updateAttachment(attachmentId: string, updates: Partial<InsertAttachment>): Promise<ActivityAttachment | undefined> {
    return smsAttachmentStorage.updateAttachment(attachmentId, updates);
  }

  // Medicaid exemptions methods - delegated to exemptionStorage
  async getAllMedicaidExemptions(): Promise<MedicaidExemption[]> {
    return exemptionStorage.getAllMedicaidExemptions();
  }

  async getActiveMedicaidExemptions(): Promise<MedicaidExemption[]> {
    return exemptionStorage.getActiveMedicaidExemptions();
  }

  async createMedicaidExemption(exemption: InsertMedicaidExemption): Promise<MedicaidExemption> {
    return exemptionStorage.createMedicaidExemption(exemption);
  }

  async updateMedicaidExemption(id: string, updates: Partial<InsertMedicaidExemption>): Promise<MedicaidExemption | undefined> {
    return exemptionStorage.updateMedicaidExemption(id, updates);
  }

  async deleteMedicaidExemption(id: string): Promise<boolean> {
    return exemptionStorage.deleteMedicaidExemption(id);
  }

  async getMedicaidExemption(id: string): Promise<MedicaidExemption | undefined> {
    return exemptionStorage.getMedicaidExemption(id);
  }

  async reorderMedicaidExemptions(items: { id: string; sortOrder: number }[]): Promise<void> {
    return exemptionStorage.reorderMedicaidExemptions(items);
  }

  // State-customizable Medicaid exemptions methods - delegated to exemptionStorage
  async ensureStateExemptionsExist(state: string): Promise<void> {
    return exemptionStorage.ensureStateExemptionsExist(state);
  }

  async getExemptionsByState(state: string): Promise<MedicaidExemption[]> {
    return exemptionStorage.getExemptionsByState(state);
  }

  async resetStateExemptionsToDefaults(state: string): Promise<void> {
    return exemptionStorage.resetStateExemptionsToDefaults(state);
  }

  // User exemption history methods - delegated to exemptionStorage
  async getUserExemptionHistory(userId: string): Promise<UserExemptionHistory[]> {
    return exemptionStorage.getUserExemptionHistory(userId);
  }

  async getUserExemptionsByMedicaidExemptionId(medicaidExemptionId: string): Promise<UserExemptionHistory[]> {
    return exemptionStorage.getUserExemptionsByMedicaidExemptionId(medicaidExemptionId);
  }

  async createUserExemptionHistory(exemptionHistory: InsertUserExemptionHistory): Promise<UserExemptionHistory> {
    return exemptionStorage.createUserExemptionHistory(exemptionHistory);
  }

  async updateUserExemptionHistory(id: string, updates: Partial<InsertUserExemptionHistory>): Promise<UserExemptionHistory | undefined> {
    return exemptionStorage.updateUserExemptionHistory(id, updates);
  }

  async deleteUserExemptionHistory(id: string): Promise<boolean> {
    return exemptionStorage.deleteUserExemptionHistory(id);
  }

  async getExemptionById(exemptionId: string): Promise<(UserExemptionHistory & { exemptionName?: string }) | undefined> {
    return exemptionStorage.getExemptionById(exemptionId);
  }

  // User exemption attachment methods - delegated to exemptionStorage
  async getExemptionAttachments(exemptionId: string): Promise<any[]> {
    return exemptionStorage.getExemptionAttachments(exemptionId);
  }

  async getExemptionAttachment(attachmentId: string): Promise<UserExemptionAttachment | undefined> {
    return exemptionStorage.getExemptionAttachment(attachmentId);
  }

  async createExemptionAttachment(attachment: InsertUserExemptionAttachment): Promise<UserExemptionAttachment> {
    return exemptionStorage.createExemptionAttachment(attachment);
  }

  async updateExemptionAttachmentDescription(attachmentId: string, description: string): Promise<boolean> {
    return exemptionStorage.updateExemptionAttachmentDescription(attachmentId, description);
  }

  async deleteExemptionAttachment(attachmentId: string): Promise<boolean> {
    return exemptionStorage.deleteExemptionAttachment(attachmentId);
  }

  // Exemption notes methods - delegated to exemptionStorage
  async getExemptionNotes(exemptionId: string): Promise<(ExemptionNote & { authorUsername?: string })[]> {
    return exemptionStorage.getExemptionNotes(exemptionId);
  }

  async getExemptionNoteById(id: string): Promise<ExemptionNote | null> {
    return exemptionStorage.getExemptionNoteById(id);
  }

  async createExemptionNote(note: InsertExemptionNote): Promise<ExemptionNote> {
    return exemptionStorage.createExemptionNote(note);
  }

  async updateExemptionNote(id: string, updates: Partial<InsertExemptionNote>): Promise<ExemptionNote | undefined> {
    return exemptionStorage.updateExemptionNote(id, updates);
  }

  async deleteExemptionNote(id: string): Promise<boolean> {
    return exemptionStorage.deleteExemptionNote(id);
  }

  async markExemptionNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    return exemptionStorage.markExemptionNoteAsRead(noteId, userId);
  }

  async getUnreadNotesCount(userId: string): Promise<{ exemptionNotes: number; reviewNotes: number }> {
    return exemptionStorage.getUnreadNotesCount(userId);
  }

  // Admin exemption management methods - delegated to exemptionStorage
  async getAllUserExemptions(userId?: string): Promise<(UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; medicaidExemptionName?: string; allowsPermanent?: boolean })[]> {
    return exemptionStorage.getAllUserExemptions(userId);
  }

  async getExemptionAnalytics(state: string, startDate: Date, endDate: Date, exemptionType?: string, status?: string): Promise<{
    summary: { total: number; active: number; expired: number; newThisMonth: number };
    monthlyTrend: { month: string; count: number }[];
    monthlyByStatus: { month: string; requested: number; under_review: number; waiting_on_enrollee: number; approved: number; denied: number; expired: number; withdrawn: number }[];
    byType: { type: string; count: number; percentage: number }[];
    byStatus: { status: string; count: number }[];
  }> {
    return exemptionStorage.getExemptionAnalytics(state, startDate, endDate, exemptionType, status);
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
    return exemptionStorage.getExemptionDrilldown(state, month, exemptionType, status, summaryType);
  }
  
  // State Dashboard Methods
  
  async getEnrollees(stateFilter?: string, monthFilter?: string, requestingUserId?: string): Promise<(User & { currentMonthHours?: number; complianceStatus?: string })[]> {
    return dashboardStorage.getEnrollees(stateFilter, monthFilter, requestingUserId);
  }
  
  async getStateFilteredExemptions(stateFilter?: string, requestingUserId?: string, page: number = 1, limit: number = 50, statusFilter?: string, exemptionTypeFilter?: string, searchFilter?: string, sortBy?: string, sortDirection?: string): Promise<{ exemptions: (UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; userEmail?: string; userMedicaidId?: string; medicaidExemptionName?: string; userState?: string; abbreviation?: string; description?: string; defaultDurationMonths?: number; minDurationMonths?: number; maxDurationMonths?: number; allowsPermanent?: boolean })[]; total: number; page: number; limit: number; totalPages: number }> {
    return dashboardStorage.getStateFilteredExemptions(stateFilter, requestingUserId, page, limit, statusFilter, exemptionTypeFilter, searchFilter, sortBy, sortDirection);
  }

  async getStateFilteredAvailableMonths(stateFilter?: string): Promise<string[]> {
    return dashboardStorage.getStateFilteredAvailableMonths(stateFilter);
  }

  async getAvailableStates(): Promise<string[]> {
    return dashboardStorage.getAvailableStates();
  }

  async createBatchImportMapping(userId: string, mappingName: string, importType: string, columnMappings: Record<string, string>): Promise<any> {
    return batchStorage.createBatchImportMapping(userId, mappingName, importType, columnMappings);
  }

  async getBatchImportMappings(userId: string, importType?: string): Promise<any[]> {
    return batchStorage.getBatchImportMappings(userId, importType);
  }

  async deleteBatchImportMapping(id: string, userId: string): Promise<boolean> {
    return batchStorage.deleteBatchImportMapping(id, userId);
  }

  async createBatchImportLog(userId: string, logData: any): Promise<any> {
    return batchStorage.createBatchImportLog(userId, logData);
  }

  async getBatchImportLogs(userId: string, importType?: string): Promise<any[]> {
    return batchStorage.getBatchImportLogs(userId, importType);
  }

  async deleteBatchImportLog(id: string, userId: string): Promise<boolean> {
    return batchStorage.deleteBatchImportLog(id, userId);
  }

  async createBatchJob(jobData: { importType: string; s3FileKey: string; fileName: string; columnMapping: Record<string, string>; performedByUserId: string; assignedState?: string }): Promise<any> {
    return batchStorage.createBatchJob(jobData);
  }

  async getBatchJob(jobId: string): Promise<any> {
    return batchStorage.getBatchJob(jobId);
  }

  async updateBatchJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; totalRows?: number; successCount?: number; errorCount?: number; reportS3Key?: string; issuesS3Key?: string }): Promise<any> {
    return batchStorage.updateBatchJobStatus(jobId, status, updates);
  }

  async getUserBatchJobs(userId: string, limit = 50): Promise<any[]> {
    return batchStorage.getUserBatchJobs(userId, limit);
  }

  async getQueuedBatchJobs(): Promise<any[]> {
    return batchStorage.getQueuedBatchJobs();
  }

  async deleteBatchJob(jobId: string, userId: string): Promise<boolean> {
    return batchStorage.deleteBatchJob(jobId, userId);
  }

  // Alert detection job queue methods - delegated to alertStorage
  async createAlertJob(jobData: { attachmentId?: string; activityId: string; userId: string; s3Bucket?: string; s3Key?: string; fileType?: string }): Promise<any> {
    return alertStorage.createAlertJob(jobData);
  }

  // Alias for createAlertJob - used by fraud detection code
  async createFraudJob(jobData: { attachmentId?: string; activityId: string; userId: string; s3Bucket?: string; s3Key?: string; fileType?: string }): Promise<any> {
    return this.createAlertJob(jobData);
  }

  async getAlertJob(jobId: string): Promise<any> {
    return alertStorage.getAlertJob(jobId);
  }

  async updateAlertJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] }, fromStatus?: string): Promise<{ success: boolean; job?: any }> {
    return alertStorage.updateAlertJobStatus(jobId, status, updates, fromStatus);
  }

  async getQueuedAlertJobs(): Promise<any[]> {
    return alertStorage.getQueuedAlertJobs();
  }
  
  async deleteAlertJob(jobId: string): Promise<boolean> {
    return alertStorage.deleteAlertJob(jobId);
  }
  
  // User alerts (normalized table) methods - delegated to alertStorage
  async createUserAlert(
    alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any },
    activityIds: string[]
  ): Promise<any> {
    return alertStorage.createUserAlert(alertData, activityIds);
  }
  
  async getUserAlertsForMonth(userId: string, year: number, month: number): Promise<any[]> {
    return alertStorage.getUserAlertsForMonth(userId, year, month);
  }
  
  async getUserAlertsWithActivities(userId: string): Promise<any[]> {
    return alertStorage.getUserAlertsWithActivities(userId);
  }
  
  async clearUserAlertsForMonth(userId: string, year: number, month: number): Promise<void> {
    return alertStorage.clearUserAlertsForMonth(userId, year, month);
  }
  
  async clearActivityLevelAlerts(activityId: string): Promise<void> {
    return alertStorage.clearActivityLevelAlerts(activityId);
  }
  
  async replaceUserAlertsForMonth(
    userId: string,
    year: number,
    month: number,
    alerts: Array<{ alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }; activityIds: string[] }>
  ): Promise<void> {
    return alertStorage.replaceUserAlertsForMonth(userId, year, month, alerts);
  }
  
  // State portal - enrollee compliance tracking with alert filtering - delegated to alertStorage
  async getEnrolleesWithAlerts(filters: { state?: string; search?: string; complianceStatus?: string; alertSeverity?: string; alertReviewStatus?: string; month?: string; viewTab?: string }): Promise<any[]> {
    return alertStorage.getEnrolleesWithAlerts(filters);
  }
  
  async getEnrolleeAlertDetails(userId: string, yearMonth?: string): Promise<any[]> {
    return alertStorage.getEnrolleeAlertDetails(userId, yearMonth);
  }
  
  async updateAlertReview(alertId: string, reviewData: { reviewStatus: string; reviewNotes?: string; reviewedBy: string }): Promise<any> {
    return alertStorage.updateAlertReview(alertId, reviewData);
  }
  
  // Alert rules configuration methods - delegated to alertStorage
  async ensureDefaultRulesExist(): Promise<void> {
    return alertStorage.ensureDefaultRulesExist();
  }
  
  async ensureMonthlyComplianceViewExists(): Promise<void> {
    return alertStorage.ensureMonthlyComplianceViewExists();
  }
  
  async ensureStateRulesExist(state: string): Promise<void> {
    return alertStorage.ensureStateRulesExist(state);
  }
  
  async getAlertRulesByState(state: string): Promise<any[]> {
    return alertStorage.getAlertRulesByState(state);
  }

  async getUniqueAlertTypes(): Promise<string[]> {
    return alertStorage.getUniqueAlertTypes();
  }
  
  async updateAlertRule(ruleId: string, updates: { thresholds?: Record<string, any>; points?: number; active?: boolean }): Promise<any> {
    return alertStorage.updateAlertRule(ruleId, updates);
  }
  
  async resetStateRulesToDefaults(state: string): Promise<void> {
    return alertStorage.resetStateRulesToDefaults(state);
  }
  
  // Redetermination configuration methods (delegating to redeterminationStorage)
  async ensureDefaultRedeterminationConfigExists(): Promise<void> {
    return redeterminationStorage.ensureDefaultRedeterminationConfigExists();
  }
  
  async ensureStateRedeterminationConfigExists(state: string): Promise<void> {
    return redeterminationStorage.ensureStateRedeterminationConfigExists(state);
  }
  
  async getRedeterminationConfigByState(state: string): Promise<any | null> {
    return redeterminationStorage.getRedeterminationConfigByState(state);
  }
  
  async updateRedeterminationConfig(state: string, updates: { reviewFrequencyMonths?: number; minCompliantMonthsToApprove?: number; minCompliantMonthsToFlag?: number; verificationMonthsRequired?: number }): Promise<any> {
    return redeterminationStorage.updateRedeterminationConfig(state, updates);
  }
  
  async resetStateRedeterminationConfigToDefaults(state: string): Promise<void> {
    return redeterminationStorage.resetStateRedeterminationConfigToDefaults(state);
  }
  
  async ensureRedeterminationTriggerExists(): Promise<void> {
    return redeterminationStorage.ensureRedeterminationTriggerExists();
  }
  
  // Redetermination states methods (delegating to redeterminationStorage)
  async ensureStateRedeterminationStatesExist(medicaidState: string): Promise<void> {
    return redeterminationStorage.ensureStateRedeterminationStatesExist(medicaidState);
  }
  
  async getRedeterminationStates(medicaidState?: string): Promise<any[]> {
    return redeterminationStorage.getRedeterminationStates(medicaidState);
  }
  
  async getRedeterminationStateByCode(code: string, medicaidState?: string): Promise<any | null> {
    return redeterminationStorage.getRedeterminationStateByCode(code, medicaidState);
  }
  
  async getRedeterminationStateById(id: string): Promise<any | null> {
    return redeterminationStorage.getRedeterminationStateById(id);
  }
  
  async updateRedeterminationState(id: string, updates: { code?: string; label?: string; description?: string; slaDays?: number; alertDaysBefore?: number; color?: string; icon?: string; active?: boolean; commentRequired?: boolean; finalFlag?: boolean }): Promise<any> {
    return redeterminationStorage.updateRedeterminationState(id, updates);
  }
  
  async createRedeterminationState(stateData: { medicaidState: string; code: string; label: string; description?: string; finalFlag?: boolean; commentRequired?: boolean; slaDays?: number; alertDaysBefore?: number; color: string; icon: string; sortOrder: number }): Promise<any> {
    return redeterminationStorage.createRedeterminationState(stateData);
  }
  
  async deleteRedeterminationState(id: string): Promise<void> {
    return redeterminationStorage.deleteRedeterminationState(id);
  }
  
  async resetStateRedeterminationStatesToDefaults(medicaidState: string): Promise<void> {
    return redeterminationStorage.resetStateRedeterminationStatesToDefaults(medicaidState);
  }
  
  // Redetermination review methods (delegating to redeterminationStorage)
  async createRedeterminationReview(reviewData: { userId: string; reviewPeriodStart: Date; reviewPeriodEnd: Date; nextReviewDue: Date; complianceSummary: any; compliancePercentage?: number; compliantMonths?: number; eligibleMonths?: number; stateId: string }): Promise<any> {
    return redeterminationStorage.createRedeterminationReview(reviewData);
  }
  
  async createRedeterminationReviewsBatch(options: { state?: string; runDate?: Date }): Promise<{ reviewsCreated: number; autoApprovedCount: number; flaggedCount: number; executionTimeMs: number }> {
    return redeterminationStorage.createRedeterminationReviewsBatch(options);
  }
  
  async getRedeterminationReviewsByUser(userId: string): Promise<any[]> {
    return redeterminationStorage.getRedeterminationReviewsByUser(userId);
  }
  
  async getLatestRedeterminationReview(userId: string): Promise<any | null> {
    return redeterminationStorage.getLatestRedeterminationReview(userId);
  }

  async getRedeterminationReviewById(reviewId: string): Promise<any | null> {
    return redeterminationStorage.getRedeterminationReviewById(reviewId);
  }

  async updateRedeterminationReview(reviewId: string, updates: any): Promise<any> {
    return redeterminationStorage.updateRedeterminationReview(reviewId, updates);
  }
  
  async createRedeterminationReviewHistory(historyData: { reviewId: string; changedBy: string; changedByName?: string; previousStateId?: string | null; newStateId: string; changeNotes?: string }): Promise<any> {
    return redeterminationStorage.createRedeterminationReviewHistory(historyData);
  }
  
  async getRedeterminationReviewHistory(reviewId: string): Promise<any[]> {
    return redeterminationStorage.getRedeterminationReviewHistory(reviewId);
  }
  
  async createRedeterminationReviewNote(noteData: { reviewId: string; authorUserId: string; authorType: string; noteText: string; isInternal: boolean }): Promise<any> {
    return redeterminationStorage.createRedeterminationReviewNote(noteData);
  }
  
  async getRedeterminationReviewNotes(reviewId: string): Promise<any[]> {
    return redeterminationStorage.getRedeterminationReviewNotes(reviewId);
  }
  
  async deleteRedeterminationReviewNote(noteId: string): Promise<void> {
    return redeterminationStorage.deleteRedeterminationReviewNote(noteId);
  }

  async markRedeterminationReviewNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    return redeterminationStorage.markRedeterminationReviewNoteAsRead(noteId, userId);
  }
  
  // Generic attachment methods (redetermination reviews, notes, exemptions)
  async createGenericAttachment(attachment: any): Promise<any> {
    const { attachments } = await import('@shared/schema');
    
    const result = await db
      .insert(attachments)
      .values({
        attachableType: attachment.attachableType,
        attachableId: attachment.attachableId,
        fileName: attachment.fileName,
        originalName: attachment.originalName,
        fileSize: attachment.fileSize,
        fileType: attachment.fileType,
        s3Key: attachment.s3Key,
        s3Bucket: attachment.s3Bucket,
        uploadedBy: attachment.uploadedBy,
        description: attachment.description,
      })
      .returning();
    
    return result[0];
  }
  
  async getGenericAttachmentsByParent(attachableType: string, attachableId: string): Promise<any[]> {
    const { attachments, users } = await import('@shared/schema');
    
    const results = await db
      .select({
        id: attachments.id,
        attachableType: attachments.attachableType,
        attachableId: attachments.attachableId,
        fileName: attachments.fileName,
        originalName: attachments.originalName,
        fileSize: attachments.fileSize,
        fileType: attachments.fileType,
        s3Key: attachments.s3Key,
        s3Bucket: attachments.s3Bucket,
        uploadedAt: attachments.uploadedAt,
        uploadedBy: attachments.uploadedBy,
        description: attachments.description,
        uploaderFirstName: users.firstName,
        uploaderLastName: users.lastName,
        uploaderUsername: users.username,
      })
      .from(attachments)
      .leftJoin(users, eq(attachments.uploadedBy, users.id))
      .where(and(
        eq(attachments.attachableType, attachableType),
        eq(attachments.attachableId, attachableId)
      ))
      .orderBy(desc(attachments.uploadedAt));
    
    return results;
  }
  
  async getGenericAttachment(attachmentId: string): Promise<any | undefined> {
    const { attachments } = await import('@shared/schema');
    
    const result = await db
      .select()
      .from(attachments)
      .where(eq(attachments.id, attachmentId))
      .limit(1);
    
    return result[0];
  }
  
  async deleteGenericAttachment(attachmentId: string): Promise<boolean> {
    const { attachments } = await import('@shared/schema');
    
    const result = await db
      .delete(attachments)
      .where(eq(attachments.id, attachmentId))
      .returning();
    
    return result.length > 0;
  }

  async getRedeterminationReviewsList(filters: { search?: string; status?: string; outcome?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number; offset?: number }): Promise<{ reviews: any[]; total: number; totalPages: number }> {
    return redeterminationStorage.getRedeterminationReviewsList(filters);
  }

  async getRedeterminationReviewsWithHistory(filters: { search?: string; status?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string }): Promise<any[]> {
    return redeterminationStorage.getRedeterminationReviewsWithHistory(filters);
  }

  async getRedeterminationReviewsHistoryExport(filters: { search?: string; status?: string; outcome?: string; sortBy?: string }): Promise<any[]> {
    return redeterminationStorage.getRedeterminationReviewsHistoryExport(filters);
  }
  
  async getMonthlyComplianceHistory(userId: string, year?: number, month?: number): Promise<any[]> {
    return complianceStorage.getMonthlyComplianceHistory(userId, year, month);
  }
  
  async createRequiredHoursHistory(data: { userId: string; requiredHours: number; effectiveDate: Date; reason?: string; createdBy?: string }): Promise<void> {
    return complianceStorage.createRequiredHoursHistory(data);
  }
  
  async getRequiredHoursHistory(userId: string): Promise<any[]> {
    return complianceStorage.getRequiredHoursHistory(userId);
  }
  
  async createCaseManager(caseManagerData: InsertCaseManager): Promise<CaseManager> {
    return caseManagerStorage.createCaseManager(caseManagerData);
  }
  
  async getCaseManager(userId: string): Promise<CaseManager | null> {
    return caseManagerStorage.getCaseManager(userId);
  }
  
  async getCaseManagersByState(state: string): Promise<(CaseManager & { email?: string; firstName?: string; lastName?: string; role?: string; enrolleeCount?: number })[]> {
    return caseManagerStorage.getCaseManagersByState(state);
  }
  
  async updateCaseManager(userId: string, updates: Partial<InsertCaseManager>): Promise<CaseManager | undefined> {
    return caseManagerStorage.updateCaseManager(userId, updates);
  }
  
  async validateInvitationToken(token: string): Promise<CaseManager | null> {
    return caseManagerStorage.validateInvitationToken(token);
  }
  
  async acceptInvitation(token: string, password: string): Promise<{ user: User; caseManager: CaseManager } | null> {
    return caseManagerStorage.acceptInvitation(token, password);
  }
  
  async resendInvitation(userId: string, newToken: string): Promise<boolean> {
    return caseManagerStorage.resendInvitation(userId, newToken);
  }
  
  async updateCaseManagerFilters(userId: string, exemptionFilters: string[]): Promise<CaseManager | undefined> {
    return caseManagerStorage.updateCaseManagerFilters(userId, exemptionFilters);
  }
  
  async toggleCaseManagerActive(userId: string, isActive: boolean): Promise<boolean> {
    return caseManagerStorage.toggleCaseManagerActive(userId, isActive);
  }

  // Mobile storage methods
  async createMobileRefreshToken(tokenData: InsertMobileRefreshToken): Promise<MobileRefreshToken> {
    return mobileStorageModule.createMobileRefreshToken(tokenData);
  }

  async getMobileRefreshToken(token: string): Promise<MobileRefreshToken | undefined> {
    return mobileStorageModule.getMobileRefreshToken(token);
  }

  async updateMobileRefreshTokenLastUsed(tokenId: string): Promise<void> {
    return mobileStorageModule.updateMobileRefreshTokenLastUsed(tokenId);
  }

  async revokeMobileRefreshToken(token: string): Promise<void> {
    return mobileStorageModule.revokeMobileRefreshToken(token);
  }

  async revokeAllMobileRefreshTokens(userId: string): Promise<void> {
    return mobileStorageModule.revokeAllMobileRefreshTokens(userId);
  }

  async cleanupExpiredRefreshTokens(): Promise<number> {
    return mobileStorageModule.cleanupExpiredRefreshTokens();
  }
}

// Use DatabaseStorage when any database URL is available
function hasDatabase() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  switch (nodeEnv) {
    case 'production':
      // Production requires explicit DATABASE_URL_PROD (no fallback)
      return !!process.env.DATABASE_URL_PROD;
    case 'test':
      return !!(process.env.DATABASE_URL_TEST || process.env.DATABASE_URL);
    case 'development':
    default:
      return !!(process.env.DATABASE_URL_DEV || process.env.DATABASE_URL);
  }
}

export const storage = hasDatabase() ? new DatabaseStorage() : new MemStorage();
