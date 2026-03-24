import { 
  type User, 
  type InsertUser, 
  type UpsertUser, 
  type RegisterUser, 
  type LoginUser, 
  type InsertUserLogin, 
  type UserLogin,
  type UserRole,
  type Enrollee,
  users, 
  userLogins,
  notificationPreferences,
  activities,
  activityAttachments,
  smsMessages,
  userExemptionHistory,
  userExemptionAttachments,
  exemptionNotes,
  enrollees
} from "@shared/schema";
import { validateAndNormalizePhone } from "@shared/phoneUtils";
import bcrypt from "bcrypt";
import { db } from "../db";
import { eq, sql } from "drizzle-orm";
import type { IUserStorage, IUserLoginStorage } from "./interfaces";

export async function getEnrolleeByUserId(userId: string): Promise<Enrollee | null> {
  const result = await db.select().from(enrollees).where(eq(enrollees.userId, userId)).limit(1);
  return result[0] || null;
}

export class UserStorage implements IUserStorage, IUserLoginStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`LOWER(${users.username}) = LOWER(${username})`);
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(sql`LOWER(${users.email}) = LOWER(${email})`);
    return user;
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | undefined> {
    const { normalized } = validateAndNormalizePhone(phoneNumber);
    if (!normalized) {
      console.log(`❌ Invalid phone number format: ${phoneNumber}`);
      return undefined;
    }
    
    console.log(`🔍 Looking for user with normalized phone: ${normalized}`);
    
    const result = await db
      .select({ user: users, enrollee: enrollees })
      .from(enrollees)
      .innerJoin(users, eq(users.id, enrollees.userId))
      .where(sql`REGEXP_REPLACE(${enrollees.cellNumber}, '[^0-9]', '', 'g') = ${normalized}`)
      .limit(1);
    
    if (result.length > 0) {
      const { user, enrollee } = result[0];
      console.log(`✅ Found user: ${user.username} with phone ${enrollee.cellNumber}`);
      return user;
    }
    
    console.log(`❌ No user found for phone number: ${normalized}`);
    return undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const trimmedUser = {
      ...insertUser,
      username: insertUser.username?.trim(),
      email: insertUser.email?.trim(),
      profileImageUrl: null,
      oauthProvider: null,
      oauthId: null
    };
    
    const [user] = await db
      .insert(users)
      .values(trimmedUser)
      .returning();
    return user;
  }

  async updateUser(id: string, updates: Partial<InsertUser>): Promise<User | undefined> {
    const enrolleeFields = ['medicaidId', 'medicaidState', 'medicaidStartDate', 'medicaidEnrolledThroughDate', 
                           'birthdate', 'cellNumber', 'address', 'city', 'state', 'zipCode', 'nextRedeterminationDue'];
    
    const enrolleeUpdates: Record<string, unknown> = {};
    const userUpdates: Record<string, unknown> = {};
    
    for (const [key, value] of Object.entries(updates)) {
      if (enrolleeFields.includes(key)) {
        enrolleeUpdates[key] = value;
      } else {
        userUpdates[key] = value;
      }
    }
    
    if (Object.keys(enrolleeUpdates).length > 0) {
      const updateResult = await db
        .update(enrollees)
        .set({ ...enrolleeUpdates, updatedAt: new Date() })
        .where(eq(enrollees.userId, id))
        .returning();
      
      if (updateResult.length === 0) {
        await db
          .insert(enrollees)
          .values({ userId: id, ...enrolleeUpdates })
          .onConflictDoNothing();
      }
    }
    
    const [updatedUser] = await db
      .update(users)
      .set({ ...userUpdates, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    
    return updatedUser;
  }

  async updateMedicaidAccount(id: string, updates: { medicaidState?: string | null; medicaidId?: string | null; medicaidStartDate?: Date | null; medicaidEnrolledThroughDate?: Date | null }): Promise<User | undefined> {
    await db
      .update(enrollees)
      .set({
        medicaidState: updates.medicaidState,
        medicaidId: updates.medicaidId,
        medicaidStartDate: updates.medicaidStartDate,
        medicaidEnrolledThroughDate: updates.medicaidEnrolledThroughDate,
        updatedAt: new Date(),
      })
      .where(eq(enrollees.userId, id));
    
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async registerUser(userData: RegisterUser): Promise<User> {
    const trimmedUsername = userData.username?.trim();
    const trimmedEmail = userData.email?.trim();
    
    const existingUser = await this.getUserByUsername(trimmedUsername);
    if (existingUser) {
      throw new Error("Username already exists");
    }

    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(userData.password, saltRounds);

    const [user] = await db
      .insert(users)
      .values({
        username: trimmedUsername,
        password: hashedPassword,
        email: trimmedEmail,
        firstName: userData.firstName,
        lastName: userData.lastName,
        preferredLanguage: userData.preferredLanguage,
      })
      .returning();
    
    // Create enrollee record with address and Medicaid data
    await db
      .insert(enrollees)
      .values({
        userId: user.id,
        medicaidId: userData.medicaidId || null,
        medicaidState: userData.medicaidState || null,
        birthdate: userData.birthdate ? new Date(userData.birthdate) : null,
        cellNumber: userData.cellNumber || null,
        address: userData.address || null,
        city: userData.city || null,
        state: userData.state || null,
        zipCode: userData.zipCode || null,
      })
      .onConflictDoNothing();
    
    // Note: Notification preferences are created automatically by database trigger
    // (trigger_create_notification_preferences) - no need to insert them here
    
    return user;
  }

  async authenticateUser(credentials: LoginUser): Promise<User | null> {
    const trimmedUsername = credentials.username?.trim();
    
    let user = await this.getUserByUsername(trimmedUsername);
    if (!user) {
      user = await this.getUserByEmail(trimmedUsername);
    }
    if (!user) {
      const digitsOnly = trimmedUsername.replace(/\D/g, '');
      if (digitsOnly.length >= 10) {
        user = await this.getUserByPhoneNumber(trimmedUsername) || undefined;
      }
    }
    
    if (!user) {
      return null;
    }

    if (!user.password) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(credentials.password, user.password);
    if (!isPasswordValid) {
      return null;
    }

    if (!user.emailVerified) {
      return null;
    }

    return user;
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<boolean> {
    const user = await this.getUser(userId);
    if (!user || !user.password) {
      return false;
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
    if (!isCurrentPasswordValid) {
      return false;
    }

    const saltRounds = 10;
    const hashedNewPassword = await bcrypt.hash(newPassword, saltRounds);
    
    const [updatedUser] = await db
      .update(users)
      .set({ 
        password: hashedNewPassword,
        updatedAt: new Date() 
      })
      .where(eq(users.id, userId))
      .returning();
    
    return !!updatedUser;
  }

  async getAllUsers(): Promise<User[]> {
    const allUsers = await db.select().from(users);
    
    const allEnrollees = await db.select().from(enrollees);
    const enrolleeMap = new Map(allEnrollees.map(e => [e.userId, e]));
    
    return allUsers;
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values({
        email: userData.email ?? `${userData.id}@oauth.user`,
        firstName: userData.firstName || "Unknown",
        lastName: userData.lastName || "User", 
        profileImageUrl: userData.profileImageUrl ?? undefined,
        oauthProvider: "replit",
        oauthId: userData.id,
        emailVerified: true,
        preferredLanguage: "en"
      })
      .onConflictDoUpdate({
        target: users.oauthId,
        set: {
          email: userData.email ?? undefined,
          firstName: userData.firstName ?? undefined,
          lastName: userData.lastName ?? undefined,
          profileImageUrl: userData.profileImageUrl ?? undefined,
          updatedAt: new Date(),
        },
      })
      .returning();
    
    const existingPreferences = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, user.id))
      .limit(1);
    
    if (existingPreferences.length === 0) {
      const defaultNotificationTypes = [
        "compliance_reminders",
        "activity_alerts",
        "exemption_updates",
        "redetermination_notices",
        "system_announcements"
      ] as const;
      
      await db.insert(notificationPreferences).values(
        defaultNotificationTypes.map(type => ({
          userId: user.id,
          notificationType: type,
          emailEnabled: true,
          smsEnabled: false,
          thresholdValue: null,
          daysBefore: null,
        }))
      );
    }
    
    return user;
  }

  async makeAdmin(userId: string): Promise<User | undefined> {
    const [updatedUser] = await db
      .update(users)
      .set({ isAdmin: true, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updatedUser || undefined;
  }

  async removeAdmin(userId: string): Promise<User | undefined> {
    const [updatedUser] = await db
      .update(users)
      .set({ isAdmin: false, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();
    return updatedUser || undefined;
  }

  async updateUserRole(userId: string, role: UserRole, assignedState?: string | null): Promise<User | undefined> {
    const [updatedUser] = await db
      .update(users)
      .set({ 
        userRole: role, 
        isAdmin: role === 'admin',
        updatedAt: new Date() 
      })
      .where(eq(users.id, userId))
      .returning();
    return updatedUser || undefined;
  }

  async deleteUser(userId: string): Promise<boolean> {
    try {
      console.log(`🗑️ Starting user deletion process for userId: ${userId}`);
      
      const activityAttachmentsQuery = await db
        .select({
          id: activityAttachments.id,
          s3Key: activityAttachments.s3Key,
          s3Bucket: activityAttachments.s3Bucket,
          fileName: activityAttachments.fileName
        })
        .from(activityAttachments)
        .innerJoin(activities, eq(activityAttachments.activityId, activities.id))
        .where(eq(activities.userId, userId));
      
      const exemptionAttachmentsQuery = await db
        .select({
          id: userExemptionAttachments.id,
          s3Key: userExemptionAttachments.s3Key,
          s3Bucket: userExemptionAttachments.s3Bucket,
          fileName: userExemptionAttachments.fileName
        })
        .from(userExemptionAttachments)
        .where(eq(userExemptionAttachments.uploadedBy, userId));
      
      const allAttachments = [...activityAttachmentsQuery, ...exemptionAttachmentsQuery];
      console.log(`📎 Found ${allAttachments.length} attachments to delete from S3`);
      
      const { getAWSStorageService } = await import("../aws-s3");
      const s3Service = getAWSStorageService();
      
      if (s3Service && allAttachments.length > 0) {
        console.log(`🗑️ Deleting ${allAttachments.length} files from S3...`);
        for (const attachment of allAttachments) {
          try {
            const deleteResult = await s3Service.deleteFile(attachment.s3Key);
            if (deleteResult.success) {
              console.log(`✅ Deleted S3 file: ${attachment.fileName} (${attachment.s3Key})`);
            } else {
              console.error(`❌ Failed to delete S3 file: ${attachment.fileName} (${attachment.s3Key}) - ${deleteResult.error}`);
            }
          } catch (error) {
            console.error(`❌ Error deleting S3 file ${attachment.s3Key}:`, error);
          }
        }
      } else if (allAttachments.length > 0) {
        console.warn(`⚠️ AWS S3 service not available, but ${allAttachments.length} attachments should be deleted`);
      }
      
      const userActivities = await db
        .select({ id: activities.id })
        .from(activities)
        .where(eq(activities.userId, userId));
      
      if (userActivities.length > 0) {
        for (const activity of userActivities) {
          await db
            .update(smsMessages)
            .set({ activityId: null })
            .where(eq(smsMessages.activityId, activity.id));
        }
      }
      
      await db.delete(smsMessages).where(eq(smsMessages.userId, userId));
      await db.delete(activities).where(eq(activities.userId, userId));
      await db.delete(userExemptionAttachments).where(eq(userExemptionAttachments.uploadedBy, userId));
      await db.delete(exemptionNotes).where(eq(exemptionNotes.authorUserId, userId));
      await db.delete(userExemptionHistory).where(eq(userExemptionHistory.userId, userId));
      await db.delete(userLogins).where(eq(userLogins.userId, userId));
      
      const result = await db.delete(users).where(eq(users.id, userId));
      const success = (result.rowCount || 0) > 0;
      
      if (success) {
        console.log(`✅ User ${userId} successfully deleted with all associated data and S3 files`);
      } else {
        console.error(`❌ Failed to delete user ${userId} from database`);
      }
      
      return success;
    } catch (error) {
      console.error("Error deleting user:", error);
      return false;
    }
  }

  async setPasswordResetToken(email: string, token: string, expiry: Date): Promise<boolean> {
    try {
      const [updatedUser] = await db
        .update(users)
        .set({ 
          resetToken: token, 
          resetTokenExpiry: expiry,
          updatedAt: new Date() 
        })
        .where(eq(users.email, email))
        .returning();
      
      if (updatedUser) {
        console.log("🔐 New password reset token set, any previous tokens invalidated");
      }
      
      return !!updatedUser;
    } catch (error) {
      console.error("Error setting password reset token:", error);
      return false;
    }
  }

  async getUserByResetToken(token: string): Promise<User | undefined> {
    const [user] = await db
      .select()
      .from(users)
      .where(sql`${users.resetToken} = ${token} AND ${users.resetTokenExpiry} > NOW()`);
    return user || undefined;
  }

  async resetPasswordWithToken(token: string, newPassword: string): Promise<boolean> {
    try {
      const user = await this.getUserByResetToken(token);
      if (!user) {
        console.log("❌ Invalid or expired reset token");
        return false;
      }

      const saltRounds = 10;
      const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
      
      const [updatedUser] = await db
        .update(users)
        .set({ 
          password: hashedPassword,
          resetToken: null,
          resetTokenExpiry: null,
          emailVerified: true,
          updatedAt: new Date() 
        })
        .where(sql`${users.id} = ${user.id} AND ${users.resetToken} = ${token} AND ${users.resetTokenExpiry} > NOW()`)
        .returning();
      
      if (!updatedUser) {
        console.log("❌ Token was already used or expired during reset attempt");
        return false;
      }

      console.log("✅ Password reset successful, token invalidated");
      return true;
    } catch (error) {
      console.error("Error resetting password with token:", error);
      return false;
    }
  }

  async setEmailVerificationToken(email: string, token: string, expiry: Date): Promise<boolean> {
    try {
      const [updatedUser] = await db
        .update(users)
        .set({
          emailVerificationToken: token,
          emailVerificationExpiry: expiry,
          updatedAt: new Date(),
        })
        .where(eq(users.email, email))
        .returning();
      return !!updatedUser;
    } catch (error) {
      console.error("Error setting email verification token:", error);
      return false;
    }
  }

  async verifyEmail(token: string): Promise<User | null> {
    try {
      console.log('🔍 UserStorage.verifyEmail - searching for token:', {
        tokenLength: token?.length,
        tokenPreview: token?.substring(0, 8) + '...'
      });

      const [user] = await db
        .select()
        .from(users)
        .where(
          sql`${users.emailVerificationToken} = ${token} AND ${users.emailVerificationExpiry} > NOW()`
        );

      if (!user) {
        console.log('❌ UserStorage.verifyEmail - no matching user found');
        
        const [expiredUser] = await db
          .select({ username: users.username, email: users.email, expiry: users.emailVerificationExpiry })
          .from(users)
          .where(eq(users.emailVerificationToken, token));
        
        if (expiredUser) {
          console.log('🕐 UserStorage.verifyEmail - token found but expired:', {
            username: expiredUser.username,
            email: expiredUser.email,
            expiry: expiredUser.expiry
          });
        } else {
          console.log('🔍 UserStorage.verifyEmail - token not found in database');
        }
        
        return null;
      }

      console.log('✅ UserStorage.verifyEmail - user found, updating verification status:', {
        username: user.username,
        email: user.email,
        currentlyVerified: user.emailVerified
      });

      const [updatedUser] = await db
        .update(users)
        .set({
          emailVerified: true,
          emailVerificationToken: null,
          emailVerificationExpiry: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id))
        .returning();

      if (updatedUser) {
        console.log('✅ UserStorage.verifyEmail - user successfully verified:', {
          username: updatedUser.username,
          email: updatedUser.email,
          emailVerified: updatedUser.emailVerified
        });
      }

      return updatedUser || null;
    } catch (error) {
      console.error("❌ UserStorage.verifyEmail - database error:", {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        tokenPreview: token?.substring(0, 8) + '...'
      });
      return null;
    }
  }

  async getUserByVerificationToken(token: string): Promise<User | undefined> {
    try {
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.emailVerificationToken, token));
      return user || undefined;
    } catch (error) {
      console.error("Error getting user by verification token:", error);
      return undefined;
    }
  }

  async createUserLogin(loginData: InsertUserLogin): Promise<UserLogin> {
    const [userLogin] = await db
      .insert(userLogins)
      .values(loginData)
      .returning();
    return userLogin;
  }

  async getUserLogins(userId: string, limit = 50): Promise<UserLogin[]> {
    return await db
      .select()
      .from(userLogins)
      .where(eq(userLogins.userId, userId))
      .orderBy(sql`${userLogins.createdAt} DESC`)
      .limit(limit);
  }

  async getRecentLogins(limit = 100): Promise<UserLogin[]> {
    return await db
      .select()
      .from(userLogins)
      .orderBy(sql`${userLogins.createdAt} DESC`)
      .limit(limit);
  }
}

export const userStorage = new UserStorage();
