import type {
  User,
  InsertUser,
  UpsertUser,
  Activity,
  InsertActivity,
  RegisterUser,
  LoginUser,
  SmsMessage,
  InsertUserLogin,
  UserLogin,
  ActivityAttachment,
  InsertAttachment,
  MedicaidExemption,
  InsertMedicaidExemption,
  UserExemptionHistory,
  InsertUserExemptionHistory,
  UserExemptionAttachment,
  InsertUserExemptionAttachment,
  ExemptionNote,
  InsertExemptionNote,
  UserRole,
  CaseManager,
  InsertCaseManager,
  NotificationPreference,
  InsertNotificationPreference,
  MobileRefreshToken,
  InsertMobileRefreshToken,
} from "@shared/schema";

export interface IUserStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, updates: Partial<InsertUser>): Promise<User | undefined>;
  updateMedicaidAccount(id: string, updates: { medicaidState?: string | null; medicaidId?: string | null; medicaidStartDate?: Date | null; medicaidEnrolledThroughDate?: Date | null }): Promise<User | undefined>;
  changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean>;
  setPasswordResetToken(email: string, token: string, expiry: Date): Promise<boolean>;
  getUserByResetToken(token: string): Promise<User | undefined>;
  resetPasswordWithToken(token: string, newPassword: string): Promise<boolean>;
  registerUser(user: RegisterUser): Promise<User>;
  authenticateUser(credentials: LoginUser): Promise<User | null>;
  getAllUsers(): Promise<User[]>;
  makeAdmin(userId: string): Promise<User | undefined>;
  removeAdmin(userId: string): Promise<User | undefined>;
  updateUserRole(userId: string, role: UserRole, assignedState?: string | null): Promise<User | undefined>;
  deleteUser(userId: string): Promise<boolean>;
  setEmailVerificationToken(email: string, token: string, expiry: Date): Promise<boolean>;
  verifyEmail(token: string): Promise<User | null>;
  getUserByVerificationToken(token: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;
}

export interface INotificationStorage {
  getNotificationPreferences(userId: string): Promise<NotificationPreference[]>;
  upsertNotificationPreferences(userId: string, preferences: InsertNotificationPreference[]): Promise<void>;
  provisionStateTemplates(stateCode: string): Promise<void>;
  getTemplateForSending(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null>;
  resetTemplateToDefault(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null>;
  getTemplate(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null>;
  updateTemplate(id: string, updates: any, lastModifiedBy: string): Promise<any | undefined>;
  listTemplates(stateCode?: string, templateType?: string, channel?: string): Promise<any[]>;
  deleteTemplate(id: string): Promise<boolean>;
}

export interface IActivityStorage {
  createActivity(userId: string, activity: InsertActivity): Promise<Activity>;
  getActivity(userId: string, activityId: string): Promise<Activity | undefined>;
  getActivityById(activityId: string): Promise<Activity | undefined>;
  getActivities(userId: string): Promise<(Activity & { suspicionScore?: number; flagsDetected?: number })[]>;
  getActivitiesWithAttachments(userId: string): Promise<(Activity & { attachmentCount?: number })[]>;
  getActivitiesForMonth(userId: string, year: number, month: number): Promise<(Activity & { attachmentCount?: number; firstAttachmentName?: string })[]>;
  getActivitiesByDateRange(userId: string, startDate: Date, endDate: Date): Promise<Activity[]>;
  getActivitiesByMonth(userId: string, year: number, month: number): Promise<(Activity & { attachments?: ActivityAttachment[] })[]>;
  getAvailableActivityMonths(userId: string): Promise<Array<{ year: number; month: number; count: number; monthName: string }>>;
  updateActivity(userId: string, id: string, updates: Partial<InsertActivity>, changedByUserId?: string): Promise<Activity | undefined>;
  deleteActivity(userId: string, id: string, changedByUserId?: string): Promise<boolean>;
}

export interface IAttachmentStorage {
  createAttachment(attachment: InsertAttachment): Promise<ActivityAttachment>;
  getAttachmentsByActivity(activityId: string): Promise<ActivityAttachment[]>;
  deleteAttachment(attachmentId: string): Promise<boolean>;
  getAttachment(attachmentId: string): Promise<ActivityAttachment | undefined>;
  updateAttachment(attachmentId: string, updates: Partial<InsertAttachment>): Promise<ActivityAttachment | undefined>;
}

export interface ISmsStorage {
  createSmsMessage(smsData: any): Promise<SmsMessage>;
  getSmsMessages(userId?: string): Promise<SmsMessage[]>;
  updateSmsMessage(id: string, updates: any): Promise<SmsMessage | undefined>;
}

export interface IUserLoginStorage {
  createUserLogin(loginData: InsertUserLogin): Promise<UserLogin>;
  getUserLogins(userId: string, limit?: number): Promise<UserLogin[]>;
  getRecentLogins(limit?: number): Promise<UserLogin[]>;
}

export interface IExemptionStorage {
  getAllMedicaidExemptions(): Promise<MedicaidExemption[]>;
  getActiveMedicaidExemptions(): Promise<MedicaidExemption[]>;
  createMedicaidExemption(exemption: InsertMedicaidExemption): Promise<MedicaidExemption>;
  updateMedicaidExemption(id: string, updates: Partial<InsertMedicaidExemption>): Promise<MedicaidExemption | undefined>;
  deleteMedicaidExemption(id: string): Promise<boolean>;
  getMedicaidExemption(id: string): Promise<MedicaidExemption | undefined>;
  reorderMedicaidExemptions(items: { id: string; sortOrder: number }[]): Promise<void>;
  ensureStateExemptionsExist(state: string): Promise<void>;
  getExemptionsByState(state: string): Promise<MedicaidExemption[]>;
  resetStateExemptionsToDefaults(state: string): Promise<void>;
  getUserExemptionHistory(userId: string): Promise<UserExemptionHistory[]>;
  getUserExemptionsByMedicaidExemptionId(medicaidExemptionId: string): Promise<UserExemptionHistory[]>;
  createUserExemptionHistory(exemptionHistory: InsertUserExemptionHistory): Promise<UserExemptionHistory>;
  updateUserExemptionHistory(id: string, updates: Partial<InsertUserExemptionHistory>): Promise<UserExemptionHistory | undefined>;
  deleteUserExemptionHistory(id: string): Promise<boolean>;
  getExemptionById(exemptionId: string): Promise<(UserExemptionHistory & { exemptionName?: string }) | undefined>;
  getExemptionAttachments(exemptionId: string): Promise<UserExemptionAttachment[]>;
  getExemptionAttachment(attachmentId: string): Promise<UserExemptionAttachment | undefined>;
  createExemptionAttachment(attachment: InsertUserExemptionAttachment): Promise<UserExemptionAttachment>;
  updateExemptionAttachmentDescription(attachmentId: string, description: string): Promise<boolean>;
  deleteExemptionAttachment(attachmentId: string): Promise<boolean>;
  getExemptionNotes(exemptionId: string): Promise<(ExemptionNote & { authorUsername?: string })[]>;
  getExemptionNoteById(id: string): Promise<ExemptionNote | null>;
  createExemptionNote(note: InsertExemptionNote): Promise<ExemptionNote>;
  updateExemptionNote(id: string, updates: Partial<InsertExemptionNote>): Promise<ExemptionNote | undefined>;
  deleteExemptionNote(id: string): Promise<boolean>;
  markExemptionNoteAsRead(noteId: string, userId: string): Promise<boolean>;
  getUnreadNotesCount(userId: string): Promise<{ exemptionNotes: number; reviewNotes: number }>;
  getAllUserExemptions(): Promise<(UserExemptionHistory & { username?: string; medicaidExemptionName?: string; allowsPermanent?: boolean })[]>;
  getAllUserExemptions(userId: string): Promise<(UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; medicaidExemptionName?: string; allowsPermanent?: boolean })[]>;
  getExemptionAnalytics(state: string, startDate: Date, endDate: Date, exemptionType?: string, status?: string): Promise<{
    summary: { total: number; active: number; expired: number; newThisMonth: number };
    monthlyTrend: { month: string; count: number }[];
    monthlyByStatus: { month: string; requested: number; under_review: number; waiting_on_enrollee: number; approved: number; denied: number; expired: number; withdrawn: number }[];
    byType: { type: string; count: number; percentage: number }[];
    byStatus: { status: string; count: number }[];
  }>;
  getExemptionDrilldown(state: string, month?: string, exemptionType?: string, status?: string, summaryType?: string): Promise<{
    id: string;
    firstName: string | null;
    lastName: string | null;
    exemptionName: string | null;
    status: string;
    requestDate: Date;
    effectiveDate: Date | null;
    expirationDate: Date | null;
  }[]>;
}

export interface IStateDashboardStorage {
  getEnrollees(stateFilter?: string, monthFilter?: string, requestingUserId?: string): Promise<(User & { currentMonthHours?: number; complianceStatus?: string })[]>;
  getStateFilteredExemptions(stateFilter?: string, requestingUserId?: string, page?: number, limit?: number, statusFilter?: string, exemptionTypeFilter?: string, searchFilter?: string, sortBy?: string, sortDirection?: string): Promise<{ exemptions: (UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; userEmail?: string; userMedicaidId?: string; medicaidExemptionName?: string; userState?: string })[]; total: number; page: number; limit: number; totalPages: number }>;
  getStateFilteredAvailableMonths(stateFilter?: string): Promise<string[]>;
  getAvailableStates(): Promise<string[]>;
  searchEnrolleesByState(state: string, searchQuery: string): Promise<{ id: string; firstName: string | null; lastName: string | null; medicaidId: string | null; email: string | null }[]>;
}

export interface IBatchImportStorage {
  createBatchImportMapping(userId: string, mappingName: string, importType: string, columnMappings: Record<string, string>): Promise<any>;
  getBatchImportMappings(userId: string, importType?: string): Promise<any[]>;
  deleteBatchImportMapping(id: string, userId: string): Promise<boolean>;
  createBatchImportLog(userId: string, logData: any): Promise<any>;
  getBatchImportLogs(userId: string, importType?: string): Promise<any[]>;
  deleteBatchImportLog(id: string, userId: string): Promise<boolean>;
  createBatchJob(jobData: { importType: string; s3FileKey: string; fileName: string; columnMapping: Record<string, string>; performedByUserId: string; assignedState?: string }): Promise<any>;
  getBatchJob(jobId: string): Promise<any>;
  updateBatchJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; totalRows?: number; successCount?: number; errorCount?: number; reportS3Key?: string; issuesS3Key?: string }): Promise<any>;
  getUserBatchJobs(userId: string, limit?: number): Promise<any[]>;
  getQueuedBatchJobs(): Promise<any[]>;
  deleteBatchJob(jobId: string, userId: string): Promise<boolean>;
}

export interface IAlertStorage {
  createAlertJob(jobData: { attachmentId?: string; activityId: string; userId: string; s3Bucket?: string; s3Key?: string; fileType?: string }): Promise<any>;
  getAlertJob(jobId: string): Promise<any>;
  updateAlertJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] }, fromStatus?: string): Promise<{ success: boolean; job?: any }>;
  getQueuedAlertJobs(): Promise<any[]>;
  deleteAlertJob(jobId: string): Promise<boolean>;
  createUserAlert(alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }, activityIds: string[]): Promise<any>;
  getUserAlertsForMonth(userId: string, year: number, month: number): Promise<any[]>;
  getUserAlertsWithActivities(userId: string): Promise<any[]>;
  clearUserAlertsForMonth(userId: string, year: number, month: number): Promise<void>;
  clearActivityLevelAlerts(activityId: string): Promise<void>;
  replaceUserAlertsForMonth(userId: string, year: number, month: number, alerts: Array<{ alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }; activityIds: string[] }>): Promise<void>;
  ensureDefaultRulesExist(): Promise<void>;
  ensureMonthlyComplianceViewExists(): Promise<void>;
  ensureStateRulesExist(state: string): Promise<void>;
  getAlertRulesByState(state: string): Promise<any[]>;
  getUniqueAlertTypes(): Promise<string[]>;
  updateAlertRule(ruleId: string, updates: { thresholds?: Record<string, any>; points?: number; active?: boolean }): Promise<any>;
  resetStateRulesToDefaults(state: string): Promise<void>;
  getEnrolleesWithAlerts(filters: { state?: string; search?: string; complianceStatus?: string; alertStatus?: string; alertSeverity?: string; alertReviewStatus?: string; alertType?: string; month?: string; viewTab?: string }): Promise<any[]>;
  getEnrolleeAlertDetails(userId: string, yearMonth?: string): Promise<any[]>;
  updateAlertReview(alertId: string, reviewData: { reviewStatus: string; reviewNotes?: string; reviewedBy: string }): Promise<any>;
}

export interface IRedeterminationStorage {
  ensureDefaultRedeterminationConfigExists(): Promise<void>;
  ensureStateRedeterminationConfigExists(state: string): Promise<void>;
  getRedeterminationConfigByState(state: string): Promise<any | null>;
  updateRedeterminationConfig(state: string, updates: { reviewFrequencyMonths?: number; minCompliantMonthsToApprove?: number; minCompliantMonthsToFlag?: number; verificationMonthsRequired?: number }): Promise<any>;
  resetStateRedeterminationConfigToDefaults(state: string): Promise<void>;
  ensureRedeterminationTriggerExists(): Promise<void>;
  ensureStateRedeterminationStatesExist(medicaidState: string): Promise<void>;
  getRedeterminationStates(medicaidState?: string): Promise<any[]>;
  getRedeterminationStateByCode(code: string, medicaidState?: string): Promise<any | null>;
  getRedeterminationStateById(id: string): Promise<any | null>;
  createRedeterminationState(stateData: { medicaidState: string; code: string; label: string; description?: string; finalFlag?: boolean; commentRequired?: boolean; slaDays?: number; alertDaysBefore?: number; color: string; icon: string; sortOrder: number }): Promise<any>;
  updateRedeterminationState(id: string, updates: { label?: string; description?: string; slaDays?: number; alertDaysBefore?: number; color?: string; icon?: string; active?: boolean; commentRequired?: boolean }): Promise<any>;
  deleteRedeterminationState(id: string): Promise<void>;
  resetStateRedeterminationStatesToDefaults(medicaidState: string): Promise<void>;
  createRedeterminationReview(reviewData: { userId: string; reviewPeriodStart: Date; reviewPeriodEnd: Date; nextReviewDue: Date; complianceSummary: any; compliancePercentage?: number; compliantMonths?: number; eligibleMonths?: number; stateId: string }): Promise<any>;
  createRedeterminationReviewsBatch(options: { state?: string; runDate?: Date }): Promise<{ reviewsCreated: number; autoApprovedCount: number; flaggedCount: number; executionTimeMs: number }>;
  getRedeterminationReviewsByUser(userId: string): Promise<any[]>;
  getLatestRedeterminationReview(userId: string): Promise<any | null>;
  getRedeterminationReviewById(reviewId: string): Promise<any | null>;
  updateRedeterminationReview(reviewId: string, updates: any): Promise<any>;
  getRedeterminationReviewsList(filters: { search?: string; status?: string; outcome?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number; offset?: number }): Promise<{ reviews: any[]; total: number; totalPages: number }>;
  getRedeterminationReviewsHistoryExport(filters: { search?: string; status?: string; outcome?: string; sortBy?: string }): Promise<any[]>;
  createRedeterminationReviewHistory(historyData: { reviewId: string; changedBy: string; changedByName?: string; previousStateId?: string | null; newStateId: string; changeNotes?: string }): Promise<any>;
  getRedeterminationReviewHistory(reviewId: string): Promise<any[]>;
  createRedeterminationReviewNote(noteData: { reviewId: string; authorUserId: string; authorType: string; noteText: string; isInternal: boolean }): Promise<any>;
  getRedeterminationReviewNotes(reviewId: string): Promise<any[]>;
  deleteRedeterminationReviewNote(noteId: string): Promise<void>;
  markRedeterminationReviewNoteAsRead(noteId: string, userId: string): Promise<boolean>;
}

export interface IGenericAttachmentStorage {
  createGenericAttachment(attachment: any): Promise<any>;
  getGenericAttachmentsByParent(attachableType: string, attachableId: string): Promise<any[]>;
  getGenericAttachment(attachmentId: string): Promise<any | undefined>;
  deleteGenericAttachment(attachmentId: string): Promise<boolean>;
}

export interface IComplianceStorage {
  getMonthlyComplianceHistory(userId: string, year?: number, month?: number): Promise<any[]>;
  createRequiredHoursHistory(data: { userId: string; requiredHours: number; effectiveDate: Date; reason?: string; createdBy?: string }): Promise<void>;
  getRequiredHoursHistory(userId: string): Promise<any[]>;
}

export interface ICaseManagerStorage {
  createCaseManager(caseManagerData: InsertCaseManager): Promise<CaseManager>;
  getCaseManager(userId: string): Promise<CaseManager | null>;
  getCaseManagersByState(state: string): Promise<(CaseManager & { email?: string; firstName?: string; lastName?: string; role?: string; enrolleeCount?: number })[]>;
  updateCaseManager(userId: string, updates: Partial<InsertCaseManager>): Promise<CaseManager | undefined>;
  validateInvitationToken(token: string): Promise<CaseManager | null>;
  acceptInvitation(token: string, password: string): Promise<{ user: User; caseManager: CaseManager } | null>;
  resendInvitation(userId: string, newToken: string): Promise<boolean>;
  updateCaseManagerFilters(userId: string, exemptionFilters: string[]): Promise<CaseManager | undefined>;
  toggleCaseManagerActive(userId: string, isActive: boolean): Promise<boolean>;
}

export interface IMobileStorage {
  createMobileRefreshToken(tokenData: InsertMobileRefreshToken): Promise<MobileRefreshToken>;
  getMobileRefreshToken(token: string): Promise<MobileRefreshToken | undefined>;
  updateMobileRefreshTokenLastUsed(tokenId: string): Promise<void>;
  revokeMobileRefreshToken(token: string): Promise<void>;
  revokeAllMobileRefreshTokens(userId: string): Promise<void>;
  cleanupExpiredRefreshTokens(): Promise<number>;
}

export type IStorage = 
  IUserStorage & 
  INotificationStorage & 
  IActivityStorage & 
  IAttachmentStorage & 
  ISmsStorage & 
  IUserLoginStorage & 
  IExemptionStorage & 
  IStateDashboardStorage & 
  IBatchImportStorage & 
  IAlertStorage & 
  IRedeterminationStorage & 
  IGenericAttachmentStorage & 
  IComplianceStorage & 
  ICaseManagerStorage &
  IMobileStorage;
