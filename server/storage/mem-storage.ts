import {
  type User,
  type InsertUser,
  type UpsertUser,
  type Activity,
  type InsertActivity,
  type RegisterUser,
  type LoginUser,
  type SmsMessage,
  type InsertUserLogin,
  type UserLogin,
  type ActivityAttachment,
  type InsertAttachment,
  type MedicaidExemption,
  type InsertMedicaidExemption,
  type UserExemptionHistory,
  type InsertUserExemptionHistory,
  type UserExemptionAttachment,
  type InsertUserExemptionAttachment,
  type ExemptionNote,
  type InsertExemptionNote,
  type UserRole,
  type CaseManager,
  type InsertCaseManager,
  type NotificationPreference,
  type InsertNotificationPreference,
  type MobileRefreshToken,
  type InsertMobileRefreshToken,
} from "@shared/schema";
import { randomUUID } from "crypto";
import bcrypt from "bcrypt";
import type { IStorage } from "./interfaces";

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private activities: Map<string, Activity>;
  private smsMessages: Map<string, SmsMessage>;
  private attachments: Map<string, ActivityAttachment>;

  constructor() {
    this.users = new Map();
    this.activities = new Map();
    this.smsMessages = new Map();
    this.attachments = new Map();
  }



  async getUser(id: string): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username?.toLowerCase() === username?.toLowerCase(),
    );
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.email?.toLowerCase() === email?.toLowerCase(),
    );
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.cellNumber === phoneNumber,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = randomUUID();
    const user: User = { 
      ...insertUser, 
      id, 
      email: insertUser.email,
      preferredLanguage: insertUser.preferredLanguage || "en",
      requiredMonthlyHours: insertUser.requiredMonthlyHours || "20",
      isAdmin: false,
      emailVerified: false, // New users start unverified
      emailVerificationToken: null,
      emailVerificationExpiry: null,
      resetToken: null,
      resetTokenExpiry: null,
      createdAt: new Date(),
      updatedAt: null
    };
    this.users.set(id, user);
    return user;
  }

  async updateUser(id: string, updates: Partial<InsertUser>): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user) {
      return undefined;
    }

    const updatedUser = {
      ...user,
      ...updates,
      updatedAt: new Date(),
    };
    this.users.set(id, updatedUser);
    return updatedUser;
  }

  async updateMedicaidAccount(id: string, updates: { medicaidState?: string | null; medicaidId?: string | null; medicaidStartDate?: Date | null; medicaidEnrolledThroughDate?: Date | null }): Promise<User | undefined> {
    const user = this.users.get(id);
    if (!user) {
      return undefined;
    }

    const updatedUser = {
      ...user,
      medicaidState: updates.medicaidState,
      medicaidId: updates.medicaidId,
      medicaidStartDate: updates.medicaidStartDate,
      medicaidEnrolledThroughDate: updates.medicaidEnrolledThroughDate,
      updatedAt: new Date(),
    };
    this.users.set(id, updatedUser);
    return updatedUser;
  }

  async registerUser(userData: RegisterUser): Promise<User> {
    // Check if username already exists
    const existingUser = await this.getUserByUsername(userData.username);
    if (existingUser) {
      throw new Error("Username already exists");
    }

    // Hash password
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(userData.password, saltRounds);

    const id = randomUUID();
    const user: User = {
      id,
      username: userData.username,
      password: hashedPassword,
      email: userData.email,
      firstName: userData.firstName,
      lastName: userData.lastName,
      address: userData.address,
      city: userData.city,
      state: userData.state,
      zipCode: userData.zipCode,
      cellNumber: userData.cellNumber,
      preferredLanguage: userData.preferredLanguage || "en",
      requiredMonthlyHours: userData.requiredMonthlyHours || "20",
      isAdmin: false,
      emailVerified: false, // New users start unverified
      emailVerificationToken: null,
      emailVerificationExpiry: null,
      resetToken: null,
      resetTokenExpiry: null,
      createdAt: new Date(),
      updatedAt: null
    };

    this.users.set(id, user);
    return user;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean> {
    const user = this.users.get(userId);
    if (!user) {
      return false;
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      return false;
    }

    const saltRounds = 10;
    const hashedNewPassword = await bcrypt.hash(newPassword, saltRounds);
    
    const updatedUser = {
      ...user,
      password: hashedNewPassword,
      updatedAt: new Date(),
    };
    this.users.set(userId, updatedUser);
    return true;
  }

  async authenticateUser(credentials: LoginUser): Promise<User | null> {
    // Trim the username/email input to handle extra spaces
    const trimmedUsername = credentials.username?.trim();
    
    // Try to find user by username first, then by email
    let user = await this.getUserByUsername(trimmedUsername);
    if (!user) {
      user = await this.getUserByEmail(trimmedUsername);
    }
    
    if (!user) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(credentials.password, user.password);
    if (!isPasswordValid) {
      return null;
    }

    // Only return user if email is verified
    if (!user.emailVerified) {
      return null;
    }

    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return Array.from(this.users.values());
  }

  async makeAdmin(userId: string): Promise<User | undefined> {
    const user = this.users.get(userId);
    if (!user) {
      return undefined;
    }

    const updatedUser = {
      ...user,
      isAdmin: true,
      updatedAt: new Date(),
    };
    this.users.set(userId, updatedUser);
    return updatedUser;
  }

  async removeAdmin(userId: string): Promise<User | undefined> {
    const user = this.users.get(userId);
    if (!user) {
      return undefined;
    }

    const updatedUser = {
      ...user,
      isAdmin: false,
      updatedAt: new Date(),
    };
    this.users.set(userId, updatedUser);
    return updatedUser;
  }

  async updateUserRole(userId: string, role: UserRole, assignedState?: string | null): Promise<User | undefined> {
    const user = this.users.get(userId);
    if (!user) {
      return undefined;
    }

    const updatedUser = {
      ...user,
      userRole: role,
      assignedState: assignedState || null,
      // Sync legacy isAdmin field with new role system
      isAdmin: role === 'admin',
      updatedAt: new Date(),
    };

    this.users.set(userId, updatedUser);
    return updatedUser;
  }

  async deleteUser(userId: string): Promise<boolean> {
    // First delete all user's activities
    Array.from(this.activities.entries()).forEach(([id, activity]) => {
      if (activity.userId === userId) {
        this.activities.delete(id);
      }
    });
    
    // Then delete the user
    return this.users.delete(userId);
  }

  async setEmailVerificationToken(email: string, token: string, expiry: Date): Promise<boolean> {
    const user = await this.getUserByEmail(email);
    if (!user) {
      return false;
    }

    const updatedUser = {
      ...user,
      emailVerificationToken: token,
      emailVerificationExpiry: expiry,
      updatedAt: new Date(),
    };
    this.users.set(user.id, updatedUser);
    return true;
  }

  async verifyEmail(token: string): Promise<User | null> {
    const user = Array.from(this.users.values()).find(
      (u) => u.emailVerificationToken === token && 
             u.emailVerificationExpiry && 
             u.emailVerificationExpiry > new Date()
    );

    if (!user) {
      return null;
    }

    // Clear verification token and mark email as verified
    const updatedUser = {
      ...user,
      emailVerified: true,
      emailVerificationToken: null,
      emailVerificationExpiry: null,
      updatedAt: new Date(),
    };
    this.users.set(user.id, updatedUser);
    return updatedUser;
  }

  async getUserByVerificationToken(token: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.emailVerificationToken === token
    );
  }

  async setPasswordResetToken(email: string, token: string, expiry: Date): Promise<boolean> {
    const user = await this.getUserByEmail(email);
    if (!user) {
      return false;
    }

    const updatedUser = {
      ...user,
      resetToken: token,
      resetTokenExpiry: expiry,
      updatedAt: new Date(),
    };
    this.users.set(user.id, updatedUser);
    return true;
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.resetToken === token && user.resetTokenExpiry && user.resetTokenExpiry > new Date(),
    );
  }

  async resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
    const user = await this.getUserByResetToken(token);
    if (!user) {
      return false;
    }

    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
    
    const updatedUser = {
      ...user,
      password: hashedPassword,
      resetToken: null,
      resetTokenExpiry: null,
      emailVerified: true,
      updatedAt: new Date(),
    };
    this.users.set(user.id, updatedUser);
    return true;
  }

  async createActivity(userId: string, insertActivity: InsertActivity): Promise<Activity> {
    const id = randomUUID();
    const activity: Activity = {
      ...insertActivity,
      id,
      userId,
      hours: insertActivity.hours.toString(),
      activityEndDate: insertActivity.activityEndDate || null,
      createdAt: new Date(),
    };
    this.activities.set(id, activity);
    return activity;
  }

  async getActivity(userId: string, activityId: string): Promise<Activity | undefined> {
    const activity = this.activities.get(activityId);
    if (!activity || activity.userId !== userId) return undefined;
    return activity;
  }

  async getActivityById(activityId: string): Promise<Activity | undefined> {
    return this.activities.get(activityId);
  }

  async getActivities(userId: string): Promise<(Activity & { suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] })[]> {
    return Array.from(this.activities.values())
      .filter(activity => activity.userId === userId)
      .map(activity => ({
        ...activity,
        suspicionScore: undefined,
        flagsDetected: undefined,
      }))
      .sort((a, b) => b.activityStartDate.getTime() - a.activityStartDate.getTime());
  }

  async getActivitiesWithAttachments(userId: string): Promise<(Activity & { attachmentCount?: number })[]> {
    const userActivities = Array.from(this.activities.values())
      .filter(activity => activity.userId === userId)
      .sort((a, b) => b.activityStartDate.getTime() - a.activityStartDate.getTime());
    
    return userActivities.map(activity => {
      const attachmentCount = Array.from(this.attachments.values())
        .filter(attachment => attachment.activityId === activity.id).length;
      return {
        ...activity,
        attachmentCount: attachmentCount > 0 ? attachmentCount : undefined
      };
    });
  }

  async getActivitiesByDateRange(userId: string, startDate: Date, endDate: Date): Promise<Activity[]> {
    return Array.from(this.activities.values())
      .filter(activity => 
        activity.userId === userId && 
        activity.activityStartDate >= startDate && 
        activity.activityStartDate <= endDate
      )
      .sort((a, b) => b.activityStartDate.getTime() - a.activityStartDate.getTime());
  }

  async getActivitiesByMonth(userId: string, year: number, month: number): Promise<(Activity & { attachments?: ActivityAttachment[] })[]> {
    const monthActivities = Array.from(this.activities.values())
      .filter(activity => {
        const activityDate = new Date(activity.activityStartDate);
        return activity.userId === userId &&
               activityDate.getFullYear() === year && 
               activityDate.getMonth() + 1 === month; // month param is now 1-12
      })
      .sort((a, b) => b.activityStartDate.getTime() - a.activityStartDate.getTime());
    
    return monthActivities.map(activity => {
      const attachments = Array.from(this.attachments.values())
        .filter(attachment => attachment.activityId === activity.id);
      return {
        ...activity,
        attachments: attachments.length > 0 ? attachments : undefined
      };
    });
  }

  async updateActivity(userId: string, id: string, updates: Partial<InsertActivity>): Promise<Activity | undefined> {
    const activity = this.activities.get(id);
    if (!activity || activity.userId !== userId) return undefined;

    const updatedActivity: Activity = {
      ...activity,
      ...updates,
      hours: updates.hours ? updates.hours.toString() : activity.hours,
    };
    
    this.activities.set(id, updatedActivity);
    return updatedActivity;
  }

  async deleteActivity(userId: string, id: string): Promise<boolean> {
    const activity = this.activities.get(id);
    if (!activity || activity.userId !== userId) return false;
    return this.activities.delete(id);
  }

  async createSmsMessage(smsData: any): Promise<SmsMessage> {
    const id = randomUUID();
    const smsMessage: SmsMessage = {
      id,
      userId: smsData.userId || null,
      fromNumber: smsData.fromNumber,
      toNumber: smsData.toNumber,
      messageBody: smsData.messageBody,
      messageSid: smsData.messageSid,
      status: smsData.status,
      activityId: smsData.activityId || null,
      processed: smsData.processed || false,
      errorMessage: smsData.errorMessage || null,
      // MMS support fields
      numMedia: smsData.numMedia || 0,
      mediaUrls: smsData.mediaUrls || null,
      mediaContentTypes: smsData.mediaContentTypes || null,
      hasAttachments: smsData.hasAttachments || false,
      createdAt: new Date(),
    };
    this.smsMessages.set(id, smsMessage);
    return smsMessage;
  }

  async getSmsMessages(userId?: string): Promise<SmsMessage[]> {
    const messages = Array.from(this.smsMessages.values());
    if (userId) {
      return messages.filter(msg => msg.userId === userId);
    }
    return messages;
  }

  async updateSmsMessage(id: string, updates: any): Promise<SmsMessage | undefined> {
    const smsMessage = this.smsMessages.get(id);
    if (!smsMessage) {
      return undefined;
    }

    const updatedMessage = { ...smsMessage, ...updates };
    this.smsMessages.set(id, updatedMessage);
    return updatedMessage;
  }

  // User login tracking methods - MemStorage implementation
  private userLogins: Map<string, UserLogin> = new Map();

  async createUserLogin(loginData: InsertUserLogin): Promise<UserLogin> {
    const id = randomUUID();
    const userLogin: UserLogin = {
      id,
      userId: loginData.userId,
      ipAddress: loginData.ipAddress,
      userAgent: loginData.userAgent,
      browser: loginData.browser || null,
      browserVersion: loginData.browserVersion || null,
      operatingSystem: loginData.operatingSystem || null,
      device: loginData.device || null,
      country: loginData.country || null,
      city: loginData.city || null,
      timezone: loginData.timezone || null,
      loginMethod: loginData.loginMethod || 'username',
      sessionId: loginData.sessionId || null,
      successful: loginData.successful ?? true,
      failureReason: loginData.failureReason || null,
      createdAt: new Date(),
    };
    this.userLogins.set(id, userLogin);
    return userLogin;
  }

  async getUserLogins(userId: string, limit?: number): Promise<UserLogin[]> {
    const logins = Array.from(this.userLogins.values())
      .filter(login => login.userId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return limit ? logins.slice(0, limit) : logins;
  }

  async getRecentLogins(limit = 100): Promise<UserLogin[]> {
    const logins = Array.from(this.userLogins.values())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return logins.slice(0, limit);
  }

  // Attachment methods for MemStorage
  async createAttachment(attachment: InsertAttachment): Promise<ActivityAttachment> {
    const id = randomUUID();
    const newAttachment: ActivityAttachment = {
      id,
      activityId: attachment.activityId,
      fileName: attachment.fileName,
      originalName: attachment.originalName,
      fileSize: attachment.fileSize,
      fileType: attachment.fileType,
      s3Key: attachment.s3Key,
      s3Bucket: attachment.s3Bucket,
      uploadedAt: new Date(),
    };
    this.attachments.set(id, newAttachment);
    return newAttachment;
  }

  async getAttachmentsByActivity(activityId: string): Promise<ActivityAttachment[]> {
    return Array.from(this.attachments.values())
      .filter(attachment => attachment.activityId === activityId);
  }

  async deleteAttachment(attachmentId: string): Promise<boolean> {
    return this.attachments.delete(attachmentId);
  }

  async getAttachment(attachmentId: string): Promise<ActivityAttachment | undefined> {
    return this.attachments.get(attachmentId);
  }

  async updateAttachment(attachmentId: string, updates: Partial<InsertAttachment>): Promise<ActivityAttachment | undefined> {
    const attachment = this.attachments.get(attachmentId);
    if (!attachment) return undefined;
    
    const updatedAttachment = { ...attachment, ...updates };
    this.attachments.set(attachmentId, updatedAttachment);
    return updatedAttachment;
  }

  // OAuth method for Google/Replit authentication
  async upsertUser(userData: UpsertUser): Promise<User> {
    const existingUser = this.users.get(userData.id);
    
    if (existingUser) {
      // Update existing user
      const updatedUser: User = {
        ...existingUser,
        email: userData.email || existingUser.email,
        firstName: userData.firstName || existingUser.firstName,
        lastName: userData.lastName || existingUser.lastName,
        profileImageUrl: userData.profileImageUrl || existingUser.profileImageUrl,
        updatedAt: new Date()
      };
      this.users.set(userData.id, updatedUser);
      return updatedUser;
    } else {
      // Create new user
      const newUser: User = {
        id: userData.id,
        username: null,
        password: null,
        email: userData.email || "",
        firstName: userData.firstName || "Unknown",
        lastName: userData.lastName || "User",
        address: null,
        city: null,
        state: null,
        zipCode: null,
        cellNumber: null,
        preferredLanguage: "en",
        requiredMonthlyHours: "20",
        isAdmin: false,
        emailVerified: true, // OAuth users are pre-verified
        emailVerificationToken: null,
        emailVerificationExpiry: null,
        resetToken: null,
        resetTokenExpiry: null,
        profileImageUrl: userData.profileImageUrl,
        oauthProvider: "replit",
        oauthId: userData.id,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      this.users.set(userData.id, newUser);
      return newUser;
    }
  }

  // Medicaid exemptions methods - MemStorage implementation
  private medicaidExemptions: Map<string, MedicaidExemption> = new Map();

  async getAllMedicaidExemptions(): Promise<MedicaidExemption[]> {
    return Array.from(this.medicaidExemptions.values())
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async getActiveMedicaidExemptions(): Promise<MedicaidExemption[]> {
    return Array.from(this.medicaidExemptions.values())
      .filter(exemption => exemption.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async createMedicaidExemption(exemption: InsertMedicaidExemption): Promise<MedicaidExemption> {
    const id = randomUUID();
    const newExemption: MedicaidExemption = {
      id,
      exemptionName: exemption.exemptionName,
      description: exemption.description || null,
      isActive: exemption.isActive ?? true,
      sortOrder: exemption.sortOrder ?? 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.medicaidExemptions.set(id, newExemption);
    return newExemption;
  }

  async updateMedicaidExemption(id: string, updates: Partial<InsertMedicaidExemption>): Promise<MedicaidExemption | undefined> {
    const exemption = this.medicaidExemptions.get(id);
    if (!exemption) return undefined;

    const updatedExemption: MedicaidExemption = {
      ...exemption,
      ...updates,
      updatedAt: new Date(),
    };
    this.medicaidExemptions.set(id, updatedExemption);
    return updatedExemption;
  }

  async deleteMedicaidExemption(id: string): Promise<boolean> {
    return this.medicaidExemptions.delete(id);
  }

  async getMedicaidExemption(id: string): Promise<MedicaidExemption | undefined> {
    return this.medicaidExemptions.get(id);
  }

  // User exemption history methods (stub for MemStorage)
  async getUserExemptionHistory(userId: string): Promise<UserExemptionHistory[]> {
    return [];
  }

  async getUserExemptionsByMedicaidExemptionId(medicaidExemptionId: string): Promise<UserExemptionHistory[]> {
    return [];
  }

  async createUserExemptionHistory(exemptionHistory: InsertUserExemptionHistory): Promise<UserExemptionHistory> {
    const id = randomUUID();
    const now = new Date();
    const newHistory: UserExemptionHistory = {
      id,
      ...exemptionHistory,
      appliedDate: now,
      createdAt: now,
      updatedAt: null,
      reviewedBy: null,
      reviewedDate: null,
      effectiveDate: null,
      expirationDate: null,
      lastModifiedBy: null,
    };
    return newHistory;
  }

  async updateUserExemptionHistory(id: string, updates: Partial<InsertUserExemptionHistory>): Promise<UserExemptionHistory | undefined> {
    return undefined;
  }

  async deleteUserExemptionHistory(id: string): Promise<boolean> {
    return false;
  }

  async getExemptionById(exemptionId: string): Promise<(UserExemptionHistory & { exemptionName?: string }) | undefined> {
    return undefined;
  }

  // User exemption attachment methods (stub for MemStorage)
  async getExemptionAttachments(exemptionId: string): Promise<UserExemptionAttachment[]> {
    return [];
  }

  async createExemptionAttachment(attachment: InsertUserExemptionAttachment): Promise<UserExemptionAttachment> {
    const id = randomUUID();
    const exemptionAttachment: UserExemptionAttachment = {
      ...attachment,
      id,
      uploadedAt: new Date(),
    };
    return exemptionAttachment;
  }

  async getExemptionAttachment(attachmentId: string): Promise<UserExemptionAttachment | undefined> {
    // MemStorage stub - would need to be implemented with actual storage
    return undefined;
  }

  async deleteExemptionAttachment(attachmentId: string): Promise<boolean> {
    return true;
  }

  // Exemption notes methods (stub implementation for MemStorage)
  async getExemptionNotes(exemptionId: string): Promise<(ExemptionNote & { authorUsername?: string })[]> {
    return [];
  }

  async getExemptionNoteById(id: string): Promise<ExemptionNote | null> {
    return null;
  }

  async createExemptionNote(note: InsertExemptionNote): Promise<ExemptionNote> {
    const id = randomUUID();
    const exemptionNote: ExemptionNote = {
      ...note,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    return exemptionNote;
  }

  async updateExemptionNote(id: string, updates: Partial<InsertExemptionNote>): Promise<ExemptionNote | undefined> {
    return undefined;
  }

  async deleteExemptionNote(id: string): Promise<boolean> {
    return true;
  }

  async markExemptionNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    return true;
  }

  // Admin exemption management methods (stub for MemStorage)
  async getAllUserExemptions(userId?: string): Promise<(UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; medicaidExemptionName?: string })[]> {
    return [];
  }

  async getUnreadNotesCount(userId: string): Promise<{ exemptionNotes: number; reviewNotes: number }> {
    return { exemptionNotes: 0, reviewNotes: 0 };
  }

  // Missing methods for MemStorage to implement IStorage interface
  async getAvailableActivityMonths(userId: string): Promise<Array<{ year: number; month: number; count: number; monthName: string }>> {
    return [];
  }

  async reorderMedicaidExemptions(items: { id: string; sortOrder: number }[]): Promise<void> {
    // MemStorage stub - no implementation needed
  }

  async updateExemptionAttachmentDescription(attachmentId: string, description: string): Promise<UserExemptionAttachment | undefined> {
    return undefined;
  }

  // State Dashboard Methods (stub implementations for in-memory storage)
  async getEnrollees(stateFilter?: string, monthFilter?: string, requestingUserId?: string): Promise<(User & { currentMonthHours?: number; complianceStatus?: string })[]> {
    // In-memory implementation - filter users by role and state
    const enrollees = Array.from(this.users.values()).filter(user => user.userRole === 'enrollee');
    return enrollees.map(user => ({
      ...user,
      currentMonthHours: 0,
      complianceStatus: 'unknown'
    }));
  }

  async getStateFilteredExemptions(stateFilter?: string, requestingUserId?: string, page: number = 1, limit: number = 50, statusFilter?: string, exemptionTypeFilter?: string, searchFilter?: string, sortBy?: string, sortDirection?: string): Promise<{ exemptions: (UserExemptionHistory & { username?: string; firstName?: string; lastName?: string; medicaidExemptionName?: string; userState?: string })[]; total: number; page: number; limit: number; totalPages: number }> {
    // In-memory implementation - return empty paginated response as exemptions are not implemented in MemStorage
    return {
      exemptions: [],
      total: 0,
      page: 1,
      limit: 50,
      totalPages: 1
    };
  }

  async getStateFilteredAvailableMonths(stateFilter?: string): Promise<string[]> {
    // In-memory implementation - return empty array as activities are not fully implemented in MemStorage
    return [];
  }

  async getAvailableStates(): Promise<string[]> {
    // Get unique states from users
    const states = new Set<string>();
    Array.from(this.users.values()).forEach(user => {
      if (user.medicaidState) {
        states.add(user.medicaidState);
      }
    });
    return Array.from(states).sort();
  }
  
  // Batch import stub methods (MemStorage doesn't support batch imports)
  async createBatchImportMapping(userId: string, mappingName: string, importType: string, columnMappings: Record<string, string>): Promise<any> {
    throw new Error('Batch imports are not supported in MemStorage');
  }
  
  async getBatchImportMappings(userId: string, importType?: string): Promise<any[]> {
    return [];
  }
  
  async deleteBatchImportMapping(id: string, userId: string): Promise<boolean> {
    return false;
  }
  
  async createBatchImportLog(userId: string, logData: any): Promise<any> {
    throw new Error('Batch imports are not supported in MemStorage');
  }
  
  async getBatchImportLogs(userId: string, importType?: string): Promise<any[]> {
    return [];
  }
  
  async deleteBatchImportLog(id: string, userId: string): Promise<boolean> {
    return false;
  }
  
  async createBatchJob(jobData: { importType: string; s3FileKey: string; fileName: string; columnMapping: Record<string, string>; performedByUserId: string; assignedState?: string }): Promise<any> {
    throw new Error('Batch imports are not supported in MemStorage');
  }
  
  async getBatchJob(jobId: string): Promise<any> {
    return null;
  }
  
  async updateBatchJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; totalRows?: number; successCount?: number; errorCount?: number; reportS3Key?: string; issuesS3Key?: string }): Promise<any> {
    return null;
  }
  
  async getUserBatchJobs(userId: string, limit?: number): Promise<any[]> {
    return [];
  }
  
  async getQueuedBatchJobs(): Promise<any[]> {
    return [];
  }
  
  async deleteBatchJob(jobId: string, userId: string): Promise<boolean> {
    return false;
  }
  
  // Alert detection job stub methods (MemStorage doesn't support alert detection jobs)
  async createAlertJob(jobData: { attachmentId?: string; activityId: string; userId: string; s3Bucket?: string; s3Key?: string; fileType?: string }): Promise<any> {
    throw new Error('Alert detection jobs are not supported in MemStorage');
  }
  
  async getAlertJob(jobId: string): Promise<any> {
    return null;
  }
  
  async updateAlertJobStatus(jobId: string, status: string, updates?: { startedAt?: Date; completedAt?: Date; errorMessage?: string; suspicionScore?: number; flagsDetected?: number; alertFlagDetails?: any[] }, fromStatus?: string): Promise<{ success: boolean; job?: any }> {
    return { success: false, job: null };
  }
  
  async getQueuedAlertJobs(): Promise<any[]> {
    return [];
  }
  
  async deleteAlertJob(jobId: string): Promise<boolean> {
    return false;
  }
  
  // User alerts (normalized table) stub methods
  async createUserAlert(alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }, activityIds: string[]): Promise<any> {
    throw new Error('User alerts are not supported in MemStorage');
  }
  
  async getUserAlertsForMonth(userId: string, year: number, month: number): Promise<any[]> {
    return [];
  }
  
  async getUserAlertsWithActivities(userId: string): Promise<any[]> {
    return [];
  }
  
  async clearUserAlertsForMonth(userId: string, year: number, month: number): Promise<void> {
    // No-op for MemStorage
  }
  
  async clearActivityLevelAlerts(activityId: string): Promise<void> {
    // No-op for MemStorage
  }
  
  async replaceUserAlertsForMonth(userId: string, year: number, month: number, alerts: Array<{ alertData: { userId: string; year: number; month: number; alertType: string; severity: string; points: number; message: string; metadata?: any }; activityIds: string[] }>): Promise<void> {
    throw new Error('User alerts are not supported in MemStorage');
  }
  
  // Alert rules configuration stub methods (MemStorage doesn't support alert rules)
  async ensureDefaultRulesExist(): Promise<void> {
    // No-op for MemStorage
  }
  
  async ensureMonthlyComplianceViewExists(): Promise<void> {
    // No-op for MemStorage
  }
  
  async ensureStateRulesExist(state: string): Promise<void> {
    // No-op for MemStorage
  }
  
  async getAlertRulesByState(state: string): Promise<any[]> {
    return [];
  }
  
  async updateAlertRule(ruleId: string, updates: { thresholds?: Record<string, any>; points?: number; active?: boolean }): Promise<any> {
    throw new Error('Alert rules are not supported in MemStorage');
  }
  
  async resetStateRulesToDefaults(state: string): Promise<void> {
    throw new Error('Alert rules are not supported in MemStorage');
  }
  
  // Redetermination configuration stub methods (MemStorage doesn't support redetermination)
  async ensureDefaultRedeterminationConfigExists(): Promise<void> {
    // No-op for MemStorage
  }
  
  async ensureStateRedeterminationConfigExists(state: string): Promise<void> {
    // No-op for MemStorage
  }
  
  async getRedeterminationConfigByState(state: string): Promise<any | null> {
    return null;
  }
  
  async updateRedeterminationConfig(state: string, updates: { reviewFrequencyMonths?: number; minCompliantMonthsToApprove?: number; minCompliantMonthsToFlag?: number; verificationMonthsRequired?: number }): Promise<any> {
    throw new Error('Redetermination config is not supported in MemStorage');
  }
  
  async resetStateRedeterminationConfigToDefaults(state: string): Promise<void> {
    throw new Error('Redetermination config is not supported in MemStorage');
  }
  
  async ensureRedeterminationTriggerExists(): Promise<void> {
    // No-op for MemStorage
  }
  
  // Redetermination states stub methods
  async ensureStateRedeterminationStatesExist(medicaidState: string): Promise<void> {
    // Stub - not implemented for in-memory storage
  }
  
  async getRedeterminationStates(medicaidState?: string): Promise<any[]> {
    return [];
  }
  
  async getRedeterminationStateByCode(code: string, medicaidState?: string): Promise<any | null> {
    return null;
  }
  
  async getRedeterminationStateById(id: string): Promise<any | null> {
    return null;
  }
  
  async createRedeterminationState(stateData: any): Promise<any> {
    throw new Error('Redetermination states are not supported in MemStorage');
  }
  
  async updateRedeterminationState(id: string, updates: any): Promise<any> {
    throw new Error('Redetermination states are not supported in MemStorage');
  }
  
  async deleteRedeterminationState(id: string): Promise<void> {
    throw new Error('Redetermination states are not supported in MemStorage');
  }
  
  async resetStateRedeterminationStatesToDefaults(medicaidState: string): Promise<void> {
    throw new Error('Redetermination states are not supported in MemStorage');
  }
  
  // Redetermination review stub methods
  async createRedeterminationReview(reviewData: { userId: string; reviewPeriodStart: Date; reviewPeriodEnd: Date; nextReviewDue: Date; complianceSummary: any; stateId: string }): Promise<any> {
    throw new Error('Redetermination reviews are not supported in MemStorage');
  }
  
  async createRedeterminationReviewsBatch(options: { state?: string; runDate?: Date }): Promise<{ reviewsCreated: number; autoApprovedCount: number; flaggedCount: number; executionTimeMs: number }> {
    throw new Error('Batch redetermination reviews are not supported in MemStorage');
  }
  
  async getRedeterminationReviewsByUser(userId: string): Promise<any[]> {
    return [];
  }
  
  async getLatestRedeterminationReview(userId: string): Promise<any | null> {
    return null;
  }

  async getRedeterminationReviewById(reviewId: string): Promise<any | null> {
    return null;
  }

  async updateRedeterminationReview(reviewId: string, updates: any): Promise<any> {
    throw new Error('Redetermination reviews are not supported in MemStorage');
  }

  async getRedeterminationReviewsList(filters: { search?: string; status?: string; outcome?: string; sortBy?: string; sortDirection?: string; isFinal?: string; medicaidState?: string; dateFrom?: string; dateTo?: string; page?: number; limit?: number; offset?: number }): Promise<{ reviews: any[]; total: number; totalPages: number }> {
    return { reviews: [], total: 0, totalPages: 1 };
  }

  async getRedeterminationReviewsHistoryExport(filters: { search?: string; state?: string; sortBy?: string }): Promise<any[]> {
    return [];
  }
  
  async createRedeterminationReviewHistory(historyData: { reviewId: string; changedBy: string; changedByName?: string; previousState?: string | null; newState: string; changeNotes?: string }): Promise<any> {
    throw new Error('Redetermination review history is not supported in MemStorage');
  }
  
  async getRedeterminationReviewHistory(reviewId: string): Promise<any[]> {
    return [];
  }
  
  async createRedeterminationReviewNote(noteData: { reviewId: string; authorUserId: string; authorType: string; noteText: string; isInternal: boolean }): Promise<any> {
    throw new Error('Redetermination review notes are not supported in MemStorage');
  }
  
  async getRedeterminationReviewNotes(reviewId: string): Promise<any[]> {
    return [];
  }
  
  async deleteRedeterminationReviewNote(noteId: string): Promise<void> {
    throw new Error('Redetermination review notes are not supported in MemStorage');
  }

  async markRedeterminationReviewNoteAsRead(noteId: string, userId: string): Promise<boolean> {
    return true;
  }
  
  // Generic attachment stub methods (MemStorage doesn't support attachments)
  async createGenericAttachment(attachment: any): Promise<any> {
    throw new Error('Generic attachments are not supported in MemStorage');
  }
  
  async getGenericAttachmentsByParent(attachableType: string, attachableId: string): Promise<any[]> {
    return [];
  }
  
  async getGenericAttachment(attachmentId: string): Promise<any | undefined> {
    return undefined;
  }
  
  async deleteGenericAttachment(attachmentId: string): Promise<boolean> {
    return false;
  }
  
  async getMonthlyComplianceHistory(userId: string, year?: number, month?: number): Promise<any[]> {
    return [];
  }
  
  async createRequiredHoursHistory(data: { userId: string; requiredHours: number; effectiveDate: Date; reason?: string; createdBy?: string }): Promise<void> {
    // No-op for MemStorage
  }
  
  async getRequiredHoursHistory(userId: string): Promise<any[]> {
    return [];
  }
  
  // State portal stub methods (MemStorage doesn't support state portal features)
  async getEnrolleesWithAlerts(filters: { state?: string; search?: string; complianceStatus?: string; alertStatus?: string; alertSeverity?: string; alertReviewStatus?: string; alertType?: string; month?: string; viewTab?: string }): Promise<any[]> {
    return [];
  }
  
  async getEnrolleeAlertDetails(userId: string, yearMonth?: string): Promise<any[]> {
    return [];
  }
  
  async updateAlertReview(alertId: string, reviewData: { reviewStatus: string; reviewNotes?: string; reviewedBy: string }): Promise<any> {
    throw new Error('Alert review is not supported in MemStorage');
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreference[]> {
    return [];
  }

  async upsertNotificationPreferences(userId: string, preferences: InsertNotificationPreference[]): Promise<void> {
  }

  async provisionStateTemplates(stateCode: string): Promise<void> {
  }

  async getTemplateForSending(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null> {
    return null;
  }

  async resetTemplateToDefault(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null> {
    return null;
  }

  async getTemplate(stateCode: string, templateType: string, channel: string, language: string): Promise<any | null> {
    return null;
  }

  async updateTemplate(id: string, updates: any, lastModifiedBy: string): Promise<any | undefined> {
    return undefined;
  }

  async listTemplates(stateCode?: string, templateType?: string, channel?: string): Promise<any[]> {
    return [];
  }

  async deleteTemplate(id: string): Promise<boolean> {
    return false;
  }

  async getUniqueAlertTypes(): Promise<string[]> {
    return [];
  }

  async createCaseManager(caseManagerData: InsertCaseManager): Promise<CaseManager> {
    throw new Error('Case manager is not supported in MemStorage');
  }

  async getCaseManager(userId: string): Promise<CaseManager | null> {
    return null;
  }

  async getCaseManagersByState(state: string): Promise<(CaseManager & { email?: string; firstName?: string; lastName?: string; role?: string; enrolleeCount?: number })[]> {
    return [];
  }

  async updateCaseManager(userId: string, updates: Partial<InsertCaseManager>): Promise<CaseManager | undefined> {
    return undefined;
  }

  async validateInvitationToken(token: string): Promise<CaseManager | null> {
    return null;
  }

  async acceptInvitation(token: string, password: string): Promise<{ user: User; caseManager: CaseManager } | null> {
    return null;
  }

  async resendInvitation(userId: string, newToken: string): Promise<boolean> {
    return false;
  }

  async updateCaseManagerFilters(userId: string, exemptionFilters: string[]): Promise<CaseManager | undefined> {
    return undefined;
  }

  async toggleCaseManagerActive(userId: string, isActive: boolean): Promise<boolean> {
    return false;
  }

  async getActivitiesForMonth(userId: string, year: number, month: number): Promise<(Activity & { attachmentCount?: number; firstAttachmentName?: string })[]> {
    return [];
  }

  async ensureStateExemptionsExist(state: string): Promise<void> {
  }

  async getExemptionsByState(state: string): Promise<MedicaidExemption[]> {
    return [];
  }

  async resetStateExemptionsToDefaults(state: string): Promise<void> {
  }

  // Mobile storage methods (in-memory stubs)
  private mobileRefreshTokens: Map<string, MobileRefreshToken> = new Map();

  async createMobileRefreshToken(tokenData: InsertMobileRefreshToken): Promise<MobileRefreshToken> {
    const token: MobileRefreshToken = {
      id: randomUUID(),
      userId: tokenData.userId,
      token: tokenData.token,
      deviceInfo: tokenData.deviceInfo || null,
      expiresAt: tokenData.expiresAt,
      createdAt: new Date(),
      lastUsedAt: null,
      isRevoked: false,
    };
    this.mobileRefreshTokens.set(token.token, token);
    return token;
  }

  async getMobileRefreshToken(token: string): Promise<MobileRefreshToken | undefined> {
    return this.mobileRefreshTokens.get(token);
  }

  async updateMobileRefreshTokenLastUsed(tokenId: string): Promise<void> {
    const tokens = Array.from(this.mobileRefreshTokens.values());
    for (const token of tokens) {
      if (token.id === tokenId) {
        token.lastUsedAt = new Date();
        break;
      }
    }
  }

  async revokeMobileRefreshToken(token: string): Promise<void> {
    const stored = this.mobileRefreshTokens.get(token);
    if (stored) {
      stored.isRevoked = true;
    }
  }

  async revokeAllMobileRefreshTokens(userId: string): Promise<void> {
    const tokens = Array.from(this.mobileRefreshTokens.values());
    for (const token of tokens) {
      if (token.userId === userId) {
        token.isRevoked = true;
      }
    }
  }

  async cleanupExpiredRefreshTokens(): Promise<number> {
    let count = 0;
    const now = new Date();
    const entries = Array.from(this.mobileRefreshTokens.entries());
    for (const [key, token] of entries) {
      if (token.expiresAt < now) {
        this.mobileRefreshTokens.delete(key);
        count++;
      }
    }
    return count;
  }
}
